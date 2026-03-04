import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';

export const dynamic = 'force-dynamic';

const APOLLO_KEY = process.env.APOLLO_API_KEY;
const APOLLO_BASE = 'https://api.apollo.io/v1';

// ── Apollo people/match ───────────────────────────────────────────────────
// Sends a single enrichment call. Apollo returns the person's current
// organization, title, and employment history — no Proxycurl/LinkedIn needed.
async function matchPerson(params: {
  firstName: string;
  lastName: string;
  email?: string | null;
  organizationName?: string;
}) {
  const body: Record<string, string> = {
    first_name: params.firstName,
    last_name:  params.lastName,
    reveal_personal_emails: 'false',
  };
  if (params.email)            body.email             = params.email;
  if (params.organizationName) body.organization_name = params.organizationName;

  const res = await fetch(`${APOLLO_BASE}/people/match`, {
    method: 'POST',
    headers: {
      'Content-Type':  'application/json',
      'Cache-Control': 'no-cache',
      'X-Api-Key':     APOLLO_KEY!,
    },
    body: JSON.stringify(body),
  });

  if (!res.ok) return null;
  const data = await res.json();
  return data?.person ?? null;
}

// ── Fuzzy company name match ──────────────────────────────────────────────
function companyMatches(apolloCompany: string, partnerName: string): boolean {
  const a = apolloCompany.toLowerCase();
  const p = partnerName.toLowerCase();
  const aFirst = a.split(/\s+/)[0].replace(/[^a-z]/g, '');
  const pFirst = p.split(/\s+/)[0].replace(/[^a-z]/g, '');
  return a.includes(pFirst) || p.includes(aFirst);
}

// ── Route ─────────────────────────────────────────────────────────────────
export async function POST(
  _req: NextRequest,
  { params }: { params: { id: string } }
) {
  if (!APOLLO_KEY) {
    return NextResponse.json(
      { error: 'APOLLO_API_KEY is not set.' },
      { status: 503 }
    );
  }

  const partner = await db.partner.findUnique({ where: { id: params.id } });
  if (!partner) return NextResponse.json({ error: 'Partner not found' }, { status: 404 });
  if (!partner.contactName) {
    return NextResponse.json(
      { error: 'No contact name on record — cannot verify employment.' },
      { status: 400 }
    );
  }

  const parts     = partner.contactName.trim().split(/\s+/);
  const firstName = parts[0];
  const lastName  = parts.slice(1).join(' ') || '';

  // Apollo people/match: email + name + company → current role
  const person = await matchPerson({
    firstName,
    lastName,
    email:            partner.contactEmail,
    organizationName: partner.name,
  });

  if (!person) {
    await db.partner.update({
      where: { id: params.id },
      data: {
        employmentCheckedAt: new Date(),
        employmentStatus:    'NOT_FOUND',
        employmentNote:      'Could not find a matching person in Apollo.',
      },
    });
    return NextResponse.json({ status: 'NOT_FOUND' });
  }

  // Apollo returns the current employer in person.organization.name
  // and confirms currency via employment_history entries with no end_date.
  const currentCompany: string =
    person.organization?.name ??
    (person.employment_history ?? []).find((e: any) => !e.end_date)?.organization_name ??
    '';
  const currentTitle: string =
    person.title ??
    (person.employment_history ?? []).find((e: any) => !e.end_date)?.title ??
    '';

  let status: string;
  let note: string;

  if (!currentCompany) {
    status = 'NOT_FOUND';
    note   = 'Apollo profile found but no current employer on record.';
  } else if (companyMatches(currentCompany, partner.name)) {
    status = 'CONFIRMED';
    note   = `Confirmed at ${partner.name}${currentTitle ? ` as ${currentTitle}` : ''}.`;
  } else {
    status = 'MOVED';
    note   = `Now at ${currentCompany}${currentTitle ? ` as ${currentTitle}` : ''}.`;
  }

  await db.partner.update({
    where: { id: params.id },
    data: {
      employmentCheckedAt: new Date(),
      employmentStatus:    status,
      employmentNote:      note,
    },
  });

  return NextResponse.json({
    status,
    note,
    currentCompany,
    currentTitle,
    linkedinUrl:  person.linkedin_url ?? null,
    profileName:  person.name ?? null,
  });
}
