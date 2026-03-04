import { NextRequest, NextResponse } from 'next/server';
import { getAI, withRetry } from '@/lib/ai';
import { loadProgramConfig } from '@/lib/emailWriter';

export const dynamic = 'force-dynamic';

const SYSTEM_PROMPT = `
You are a senior pharmaceutical business development executive writing a concise BD progress summary for a board of directors.

TONE: Professional, factual, measured. No hype. No promotional language.
Board members are sophisticated investors and executives — they value specificity and honesty over optimism.

FORMAT: Return ONLY valid JSON:
{
  "headline": "One sharp sentence describing the campaign overall",
  "overview": "2–3 sentences: what was done, scope, and key early signals",
  "highlights": ["Up to 3 bullet points: most notable outcomes or leads"],
  "risks": ["Up to 2 bullet points: honest notes on gaps, non-responses, or contact issues"],
  "nextSteps": "1–2 sentences: what happens next in this BD cycle"
}

RULES:
- Do not invent data not given to you
- Percentages and counts must match the data provided exactly
- If response rate is 0%, say so plainly
- Conviction levels (high/medium/developing) refer to engagement signals only
- Do not reference specific deal terms, valuations, or timelines
`.trim();

export async function POST(req: NextRequest) {
  try {
    const { stats, rows } = await req.json();
    const cfg = await loadProgramConfig();

    const respondedCompanies = rows.filter((r: any) => r.hasResponse).map((r: any) => r.name);
    const followUpDue        = rows.filter((r: any) => r.pipelineStage === 'FOLLOW_UP_DUE').map((r: any) => r.name);
    const movedContacts      = rows.filter((r: any) => r.employmentFlag === 'CONTACT_MOVED').map((r: any) => `${r.name} (contact moved)`);

    const userPrompt = `
PROGRAM: ${cfg.indication} — ${cfg.stage} ${cfg.programType}
COMPANY: ${cfg.company}
AUTHOR: ${cfg.sender}, ${cfg.senderTitle}

CAMPAIGN DATA:
- Total companies contacted: ${stats.totalContacted}
- Responses received: ${stats.totalResponded} (${stats.responseRate}% response rate)
- Breakdown by type: Pharma ${stats.byType.PHARMA}, Biotech ${stats.byType.BIOTECH}, Investor ${stats.byType.INVESTOR}, Other ${stats.byType.OTHER}
- Breakdown by region: ${Object.entries(stats.byRegion).map(([r, n]) => `${r}: ${n}`).join(', ')}
- Companies that responded: ${respondedCompanies.length ? respondedCompanies.join(', ') : 'None yet'}
- Follow-up due (no reply within window): ${followUpDue.length ? followUpDue.join(', ') : 'None'}
- Contact movement detected: ${movedContacts.length ? movedContacts.join(', ') : 'None'}

Generate the board summary.
`.trim();

    const ai = getAI();
    const message = await withRetry(() => ai.messages.create({
      model: 'claude-haiku-4-5-20251001',
      max_tokens: 600,
      system: SYSTEM_PROMPT,
      messages: [{ role: 'user', content: userPrompt }],
    }));

    const raw = message.content[0].type === 'text' ? message.content[0].text.trim() : '';
    const cleaned = raw.replace(/```json?\n?/g, '').replace(/```/g, '').trim();

    let result: any = {};
    try {
      result = JSON.parse(cleaned);
    } catch {
      result = { headline: 'BD Campaign Update', overview: cleaned };
    }

    return NextResponse.json(result);
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
