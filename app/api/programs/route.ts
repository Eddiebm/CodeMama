import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';

export const dynamic = 'force-dynamic';

// GET /api/programs — list all programs with partner + draft counts
export async function GET() {
  const programs = await db.program.findMany({
    orderBy: { createdAt: 'asc' },
    include: {
      _count: {
        select: {
          partners: true,
          drafts: { where: { status: 'PENDING' } },
        },
      },
    },
  });

  return NextResponse.json(
    programs.map(p => ({
      id: p.id,
      name: p.name,
      slug: p.slug,
      active: p.active,
      createdAt: p.createdAt,
      partnerCount: p._count.partners,
      pendingDrafts: p._count.drafts,
      config: JSON.parse(p.config),
    }))
  );
}

// POST /api/programs — create a new program
export async function POST(req: NextRequest) {
  const body = await req.json();
  const { name, slug, config } = body;

  if (!name?.trim() || !slug?.trim() || !config) {
    return NextResponse.json({ error: 'name, slug, and config are required' }, { status: 400 });
  }

  const cleanSlug = slug.toLowerCase().replace(/[^a-z0-9-]/g, '-');

  try {
    const program = await db.program.create({
      data: { name: name.trim(), slug: cleanSlug, active: true, config: JSON.stringify(config) },
    });
    return NextResponse.json({ ...program, config: JSON.parse(program.config) }, { status: 201 });
  } catch (err: any) {
    if (err.code === 'P2002') {
      return NextResponse.json({ error: `Slug "${cleanSlug}" already exists` }, { status: 409 });
    }
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
