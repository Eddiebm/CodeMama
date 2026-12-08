import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';

export const dynamic = 'force-dynamic';

// GET /api/programs/[id]
export async function GET(_: NextRequest, { params }: { params: { id: string } }) {
  const program = await db.program.findUnique({ where: { id: params.id } });
  if (!program) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  return NextResponse.json({ ...program, config: JSON.parse(program.config) });
}

// PATCH /api/programs/[id] — update name, active, or config
export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const body = await req.json();
  const { name, active, config } = body;

  const data: Record<string, unknown> = { updatedAt: new Date() };
  if (name  !== undefined) data.name   = name.trim();
  if (active !== undefined) data.active = active;
  if (config !== undefined) data.config = JSON.stringify(config);

  const program = await db.program.update({ where: { id: params.id }, data });
  return NextResponse.json({ ...program, config: JSON.parse(program.config) });
}
