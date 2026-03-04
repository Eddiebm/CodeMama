import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const from = searchParams.get('from');   // ISO date string (optional)
  const to   = searchParams.get('to');     // ISO date string (optional)

  // Fetch all partners that have at least one SENT draft
  const partners = await db.partner.findMany({
    include: {
      drafts: {
        where: { status: 'SENT' },
        orderBy: { sentAt: 'asc' },
      },
      messages: {
        where: { direction: 'INBOUND' },
        orderBy: { createdAt: 'asc' },
      },
    },
  });

  // Filter: only partners with at least one sent draft
  let contacted = partners.filter(p => p.drafts.length > 0);

  // Date range filter (based on first sent date)
  if (from || to) {
    contacted = contacted.filter(p => {
      const firstSent = p.drafts[0]?.sentAt;
      if (!firstSent) return false;
      if (from && firstSent < new Date(from)) return false;
      if (to   && firstSent > new Date(to))   return false;
      return true;
    });
  }

  const rows = contacted.map(p => {
    const sentDrafts   = p.drafts.filter(d => d.sentAt);
    const firstSentAt  = sentDrafts[0]?.sentAt ?? null;
    const lastSentAt   = sentDrafts[sentDrafts.length - 1]?.sentAt ?? null;
    const hasResponse  = p.messages.length > 0;
    const emailCount   = sentDrafts.length;

    // Pipeline stage derivation
    let pipelineStage = 'AWAITING';
    if (hasResponse) {
      pipelineStage = 'RESPONDED';
    } else if (lastSentAt) {
      const days = (Date.now() - new Date(lastSentAt).getTime()) / (1000 * 60 * 60 * 24);
      const threshold = p.region === 'CN' ? 14 : 7;
      if (days >= threshold) pipelineStage = 'FOLLOW_UP_DUE';
    }
    if (p.status === 'DONE')    pipelineStage = 'DONE';
    if (p.status === 'OPT_OUT') pipelineStage = 'OPT_OUT';

    // Simple conviction score
    let conviction: 'high' | 'medium' | 'developing' | 'pending' | 'inactive' = 'pending';
    if (pipelineStage === 'RESPONDED') conviction = 'high';
    else if (pipelineStage === 'FOLLOW_UP_DUE') conviction = 'developing';
    else if (pipelineStage === 'AWAITING') conviction = 'medium';
    else if (pipelineStage === 'DONE')    conviction = 'high';
    else if (pipelineStage === 'OPT_OUT') conviction = 'inactive';

    // Employment signal
    const empFlag = p.employmentStatus === 'MOVED' ? 'CONTACT_MOVED' : null;

    return {
      id: p.id,
      name: p.name,
      partnerType: p.partnerType,
      region: p.region,
      interest: p.interest,
      contactName:  p.contactName,
      contactTitle: p.contactTitle,
      firstSentAt:  firstSentAt?.toISOString() ?? null,
      lastSentAt:   lastSentAt?.toISOString() ?? null,
      emailCount,
      hasResponse,
      pipelineStage,
      conviction,
      employmentFlag: empFlag,
      status: p.status,
    };
  });

  // Sort: RESPONDED first, then FOLLOW_UP_DUE, then AWAITING
  const order: Record<string, number> = { RESPONDED: 0, FOLLOW_UP_DUE: 1, AWAITING: 2, DONE: 3, OPT_OUT: 4 };
  rows.sort((a, b) => (order[a.pipelineStage] ?? 5) - (order[b.pipelineStage] ?? 5));

  const totalContacted = rows.length;
  const totalResponded = rows.filter(r => r.hasResponse).length;
  const byType = { PHARMA: 0, BIOTECH: 0, INVESTOR: 0, OTHER: 0 };
  const byRegion: Record<string, number> = {};
  for (const r of rows) {
    byType[r.partnerType as keyof typeof byType] = (byType[r.partnerType as keyof typeof byType] || 0) + 1;
    byRegion[r.region] = (byRegion[r.region] || 0) + 1;
  }

  return NextResponse.json({
    generatedAt: new Date().toISOString(),
    stats: { totalContacted, totalResponded, responseRate: totalContacted ? Math.round((totalResponded / totalContacted) * 100) : 0, byType, byRegion },
    rows,
  });
}
