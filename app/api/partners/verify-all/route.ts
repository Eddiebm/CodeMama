import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const APOLLO_KEY  = process.env.APOLLO_API_KEY;
const APOLLO_BASE = 'https://api.apollo.io/v1';

// ── Apollo people/match ───────────────────────────────────────────────────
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

function companyMatches(apolloCompany: string, partnerName: string): boolean {
  const a = apolloCompany.toLowerCase();
  const p = partnerName.toLowerCase();
  const aFirst = a.split(/\s+/)[0].replace(/[^a-z]/g, '');
  const pFirst = p.split(/\s+/)[0].replace(/[^a-z]/g, '');
  return a.includes(pFirst) || p.includes(aFirst);
}

// Small delay between Apollo calls to stay within rate limits
const delay = (ms: number) => new Promise(r => setTimeout(r, ms));

// ── Route ─────────────────────────────────────────────────────────────────
export async function POST(req: NextRequest) {
  if (!APOLLO_KEY) {
    return NextResponse.json(
      { error: 'APOLLO_API_KEY is not set.' },
      { status: 503 }
    );
  }

  const body = await req.json().catch(() => ({}));
  const { ids, limit = 20 } = body as { ids?: string[]; limit?: number };

  const where = ids?.length
    ? { id: { in: ids }, contactName: { not: null } }
    : { contactName: { not: null } };

  const partners = await db.partner.findMany({
    where,
    take: limit,
    orderBy: { employmentCheckedAt: 'asc' }, // oldest check first
  });

  const results: { id: string; name: string; contact: string; status: string; note: string }[] = [];
  let confirmed = 0, moved = 0, notFound = 0, errors = 0;

  for (const partner of partners) {
    const parts     = (partner.contactName as string).trim().split(/\s+/);
    const firstName = parts[0];
    const lastName  = parts.slice(1).join(' ') || '';

    let person: any = null;
    try {
      person = await matchPerson({
        firstName,
        lastName,
        email:            partner.contactEmail,
        organizationName: partner.name,
      });
    } catch {
      errors++;
      results.push({ id: partner.id, name: partner.name, contact: partner.contactName as string, status: 'ERROR', note: 'Apollo request failed.' });
      await delay(300);
      continue;
    }

    if (!person) {
      await db.partner.update({
        where: { id: partner.id },
        data: { employmentCheckedAt: new Date(), employmentStatus: 'NOT_FOUND', employmentNote: 'No matching person found in Apollo.' },
      });
      results.push({ id: partner.id, name: partner.name, contact: partner.contactName as string, status: 'NOT_FOUND', note: 'Not found in Apollo.' });
      notFound++;
      await delay(300);
      continue;
    }

    const currentCompany: string =
      person.organization?.name ??
      (person.employment_history ?? []).find((e: any) => !e.end_date)?.organization_name ??
      '';
    const currentTitle: string =
      person.title ??
      (person.employment_history ?? []).find((e: any) => !e.end_date)?.title ??
      '';
    const stillThere = currentCompany ? companyMatches(currentCompany, partner.name) : false;

    let status: string;
    let note: string;

    if (!currentCompany) {
      status = 'NOT_FOUND'; note = 'Apollo profile found but no current employer listed.'; notFound++;
    } else if (stillThere) {
      status = 'CONFIRMED'; note = `Still at ${partner.name}${currentTitle ? ` as ${currentTitle}` : ''}.`; confirmed++;
    } else {
      status = 'MOVED'; note = `Now at ${currentCompany}${currentTitle ? ` as ${currentTitle}` : ''}.`; moved++;
    }

    await db.partner.update({
      where: { id: partner.id },
      data: { employmentCheckedAt: new Date(), employmentStatus: status, employmentNote: note },
    });

    results.push({ id: partner.id, name: partner.name, contact: partner.contactName as string, status, note });
    await delay(300); // ~3 req/sec — Apollo rate limit headroom
  }

  return NextResponse.json({ checked: results.length, confirmed, moved, notFound, errors, results });
}
