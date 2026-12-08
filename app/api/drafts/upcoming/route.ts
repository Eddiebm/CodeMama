/**
 * GET /api/drafts/upcoming
 * Returns ACTIVE partners with a followUpDue date coming up,
 * so the drafts page can show "nudge scheduled" info.
 */
import { NextResponse } from 'next/server';
import { db } from '@/lib/db';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const programId = searchParams.get('programId') ?? null;
  const days = parseInt(searchParams.get('days') ?? '30', 10);

  const until = new Date();
  until.setDate(until.getDate() + days);

  const where: Record<string, unknown> = {
    status: 'ACTIVE',
    followUpDue: { not: null, lte: until },
  };
  if (programId) where.programId = programId;

  const partners = await db.partner.findMany({
    where,
    select: {
      id: true,
      name: true,
      followUpDue: true,
      firstSentAt: true,
      programId: true,
      Program: { select: { name: true } },
    },
    orderBy: { followUpDue: 'asc' },
    take: 50,
  });

  return NextResponse.json(partners);
}
