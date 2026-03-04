import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { getAI } from '@/lib/ai';
import { researchCompany } from '@/lib/researcher';
import { loadProgramConfig } from '@/lib/emailWriter';

export const dynamic = 'force-dynamic';

const SYSTEM_PROMPT = `
You are a senior pharmaceutical business development analyst preparing internal pre-call briefings.

Return ONLY valid JSON with this structure:
{
  "companyPoints": ["...", "..."],
  "contactAssessment": {
    "decisionPower": "high | medium | low | unknown",
    "role": "One sentence on what this person likely controls or influences",
    "helpful": "One sentence on how they can help or why they are the right door",
    "watchOut": "One sentence on any limitation, risk, or reason they might not be the right contact (or null if none)"
  }
}

companyPoints: 3–4 bullets explaining WHY this company is a plausible strategic target.
Each point: one crisp sentence ≤25 words. Factual, specific, no fluff.

contactAssessment: An honest evaluation of the contact person based on their title and seniority.
- decisionPower: Do they have budget authority / partnership approval authority?
  high = C-suite, EVP, SVP with BD mandate; medium = VP/Director-level with influence; low = Manager or analyst; unknown = title absent
- role: What does their title tell you about their function and scope?
- helpful: Why are they the right person to start with?
- watchOut: Any limitation? (e.g. may not control licensing decisions, purely scientific role, may have moved, etc.) Return null if no concern.

RULES:
- Do NOT invent specific clinical data, trial results, or deal terms
- Do NOT use promotional or marketing language
- If title is absent, still assess based on name patterns and company context
- Be honest — a low-power contact is worth flagging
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

CONTACT PERSON:
- Name: ${partner.contactName || 'Not on record'}
- Title: ${partner.contactTitle || 'Not on record'}
- Employment status: ${partner.employmentStatus || 'Not verified'}${partner.employmentNote ? ` — ${partner.employmentNote}` : ''}
${researchContext ? `\nCompany homepage intelligence:\n${researchContext.slice(0, 2000)}` : '\n(No homepage data available.)'}

Generate the BD intelligence brief.
`.trim();

    const ai = getAI();
    const message = await ai.messages.create({
      model: 'claude-3-haiku-20240307',
      max_tokens: 700,
      system: SYSTEM_PROMPT,
      messages: [{ role: 'user', content: userPrompt }],
    });

    const raw = message.content[0].type === 'text' ? message.content[0].text.trim() : '';
    const cleaned = raw.replace(/```json?\n?/g, '').replace(/```/g, '').trim();

    let companyPoints: string[] = [];
    let contactAssessment: any = null;

    try {
      const parsed = JSON.parse(cleaned);
      if (Array.isArray(parsed.companyPoints)) companyPoints = parsed.companyPoints;
      if (parsed.contactAssessment) contactAssessment = parsed.contactAssessment;
    } catch {
      // Fallback: treat whole response as company points
      companyPoints = cleaned
        .split('\n')
        .map((l: string) => l.replace(/^[-•*\d.]+\s*/, '').trim())
        .filter((l: string) => l.length > 10)
        .slice(0, 5);
    }

    return NextResponse.json({ companyPoints, contactAssessment, researchUsed: researchContext.length > 0 });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
