import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { getAI } from '@/lib/ai';
import { researchCompany } from '@/lib/researcher';
import { loadProgramConfig } from '@/lib/emailWriter';

export const dynamic = 'force-dynamic';

const SYSTEM_PROMPT = `
You are a senior pharmaceutical business development analyst preparing internal pre-call briefings.

Your job is to produce a concise BD intelligence brief that tells a BD executive:
1. WHY this company is a plausible strategic target for COARE Holdings' HGSOC program
2. WHAT about their portfolio, focus, or activity makes them relevant RIGHT NOW
3. Any signals of strategic fit based on their publicly visible activity

RULES:
- Return ONLY valid JSON: { "points": ["...", "...", "..."] }
- 3 to 5 bullet points maximum
- Each point: one crisp sentence, ≤25 words
- Tone: internal analyst note — factual, specific, no fluff
- Do NOT invent specific clinical data, trial results, or deal terms
- Do NOT use promotional or marketing language
- If company research is limited, still provide a rationale based on their known therapeutic focus
`.trim();

export async function POST(
  _req: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const partner = await db.partner.findUnique({ where: { id: params.id } });
    if (!partner) return NextResponse.json({ error: 'Partner not found' }, { status: 404 });

    const cfg = await loadProgramConfig();
    const researchContext = await researchCompany(partner.name);

    const userPrompt = `
COARE HOLDINGS PROGRAM:
- Asset: ${cfg.indication} (${cfg.stage}) — ${cfg.programType}
- BD objective: ${cfg.goalDescription}
- Looking for: licensing, co-development, or investor partners with oncology focus

TARGET COMPANY:
- Name: ${partner.name}
- Type: ${partner.partnerType || 'Unknown'}
- Region: ${partner.region}
- Stated interest / focus: ${partner.interest || 'oncology / life sciences'}
- Contact: ${partner.contactName || 'unknown'}${partner.contactTitle ? ` — ${partner.contactTitle}` : ''}
${researchContext ? `\nCompany homepage intelligence:\n${researchContext.slice(0, 2000)}` : '\n(No homepage data available — brief based on company name and stated focus.)'}

Generate the BD intelligence brief for why COARE should be targeting this company.
`.trim();

    const ai = getAI();
    const message = await ai.messages.create({
      model: 'claude-3-5-haiku-20241022',
      max_tokens: 512,
      system: SYSTEM_PROMPT,
      messages: [{ role: 'user', content: userPrompt }],
    });

    const raw = message.content[0].type === 'text' ? message.content[0].text.trim() : '';
    const cleaned = raw.replace(/```json?\n?/g, '').replace(/```/g, '').trim();

    let points: string[] = [];
    try {
      const parsed = JSON.parse(cleaned);
      if (Array.isArray(parsed.points)) points = parsed.points;
    } catch {
      // Fallback: split by newlines and clean up
      points = cleaned
        .split('\n')
        .map((l: string) => l.replace(/^[-•*\d.]+\s*/, '').trim())
        .filter((l: string) => l.length > 10)
        .slice(0, 5);
    }

    return NextResponse.json({ points, researchUsed: researchContext.length > 0 });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
