/**
 * Daily partner selector — picks who to reach out to today.
 *
 * Priority order:
 * 1. Follow-ups due (followUpDue <= today, sequence 2, no existing PENDING/SENT draft for seq 2)
 * 2. Fresh outreach (status=NEW, no existing draft of any kind, has contactEmail)
 *
 * Rules enforced:
 * - One company, one outreach per sequence slot. No duplicate PENDING drafts.
 * - sequence 1 = first contact (to primary contact)
 * - sequence 2 = 4-week follow-up (to second most senior person via Apollo)
 */

import { db } from './db';
import { searchPeople } from './apollo';

const DAILY_LIMIT = parseInt(process.env.DAILY_OUTREACH_LIMIT ?? '10', 10);

// Seniority scoring: higher = more senior
const SENIORITY_SCORE: Record<string, number> = {
  'chief': 100, 'ceo': 100, 'cso': 90, 'cmo': 90, 'coo': 90, 'cfo': 90,
  'president': 85, 'executive vice president': 80, 'evp': 80,
  'senior vice president': 75, 'svp': 75,
  'vice president': 70, 'vp': 70,
  'head': 65, 'director': 60, 'senior director': 65,
  'managing director': 70, 'partner': 60,
  'principal': 55, 'senior': 50, 'lead': 45, 'manager': 40,
};

function seniorityOf(title: string): number {
  const lower = (title || '').toLowerCase();
  for (const [key, score] of Object.entries(SENIORITY_SCORE)) {
    if (lower.includes(key)) return score;
  }
  return 0;
}

/** Find the second most senior BD/oncology contact at a company via Apollo */
export async function findSecondContact(
  companyName: string,
  excludeEmail: string | null
): Promise<{ name: string; email: string; title: string } | null> {
  try {
    const result = await searchPeople({
      keywords: companyName,
      titles: [
        'Chief Business Officer', 'VP Business Development', 'Head of Business Development',
        'SVP Business Development', 'VP Oncology', 'Head of Oncology', 'Director Business Development',
        'Chief Medical Officer', 'VP Licensing', 'VP Partnerships', 'VP Strategy',
      ],
      perPage: 10,
    });

    const candidates = result.people
      .filter(p => p.email && p.email !== excludeEmail)
      .sort((a, b) => seniorityOf(b.title) - seniorityOf(a.title));

    const pick = candidates[0];
    if (!pick?.email) return null;

    return { name: pick.name, email: pick.email, title: pick.title };
  } catch {
    return null; // Apollo failure is non-fatal
  }
}

export interface SelectionResult {
  followUps: SelectedPartner[];
  fresh: SelectedPartner[];
}

export interface SelectedPartner {
  id: string;
  name: string;
  region: string;
  interest: string;
  partnerType: string;
  contactName: string | null;
  contactEmail: string | null;
  contactTitle: string | null;
  sequence: number;
  // For follow-ups, second contact is resolved here
  recipientName: string | null;
  recipientEmail: string | null;
  recipientTitle: string | null;
}

export async function selectPartnersForToday(programId?: string | null): Promise<SelectionResult> {
  const today = new Date();
  const programFilter = programId ? { programId } : {};
  const SKIP_STATUSES = ['DNC', 'NOT_INTERESTED', 'REPLIED', 'COMPLETED'];

  // ── Follow-ups due ────────────────────────────────────────────────────────
  const followUpCandidates = await db.partner.findMany({
    where: {
      ...programFilter,
      followUpDue: { lte: today },
      status: { notIn: [...SKIP_STATUSES, 'NEW', 'COMPLETED'] },
      drafts: { none: { sequence: 2, status: { in: ['PENDING', 'SENT'] } } },
    },
    take: Math.ceil(DAILY_LIMIT / 2),
    orderBy: { followUpDue: 'asc' },
  });

  // ── Fresh outreach ─────────────────────────────────────────────────────────
  const freshCandidates = await db.partner.findMany({
    where: {
      ...programFilter,
      status: 'NEW',
      contactEmail: { not: null },
      drafts: { none: {} },
    },
    take: DAILY_LIMIT - followUpCandidates.length,
    orderBy: [
      { partnerType: 'asc' },
      { createdAt: 'asc' },
    ],
  });

  // Resolve second contacts for follow-ups
  const followUps: SelectedPartner[] = await Promise.all(
    followUpCandidates.map(async p => {
      const second = await findSecondContact(p.name, p.contactEmail);
      return {
        id: p.id,
        name: p.name,
        region: p.region,
        interest: p.interest,
        partnerType: p.partnerType,
        contactName: p.contactName,
        contactEmail: p.contactEmail,
        contactTitle: p.contactTitle,
        sequence: 2,
        recipientName:  second?.name  ?? p.contactName,
        recipientEmail: second?.email ?? p.contactEmail,
        recipientTitle: second?.title ?? p.contactTitle,
      };
    })
  );

  const fresh: SelectedPartner[] = freshCandidates.map(p => ({
    id: p.id,
    name: p.name,
    region: p.region,
    interest: p.interest,
    partnerType: p.partnerType,
    contactName: p.contactName,
    contactEmail: p.contactEmail,
    contactTitle: p.contactTitle,
    sequence: 1,
    recipientName:  p.contactName,
    recipientEmail: p.contactEmail,
    recipientTitle: p.contactTitle,
  }));

  return { followUps, fresh };
}
