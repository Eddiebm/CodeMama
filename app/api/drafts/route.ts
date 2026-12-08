import { NextResponse } from 'next/server';
import { db } from '@/lib/db';

export const dynamic = 'force-dynamic';

// GET /api/drafts?status=PENDING|SENT|REJECTED|ALL&programId=<id>
export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const status    = searchParams.get('status') ?? 'PENDING';
  const programId = searchParams.get('programId') ?? null;

  const where: Record<string, unknown> = status === 'ALL' ? {} : { status };
  if (programId) where.programId = programId;

  const drafts = await db.draft.findMany({
    where,
    include: {
      Partner: { select: { name: true, region: true, partnerType: true, status: true } },
      Program: { select: { name: true } },
    },
    orderBy: { createdAt: 'desc' },
  });

  return NextResponse.json(drafts);
}
