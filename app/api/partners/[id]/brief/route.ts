import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { getAI, withRetry } from '@/lib/ai';
import { researchCompany } from '@/lib/researcher';
import { loadProgramConfig } from '@/lib/emailWriter';

export const dynamic = 'force-dynamic';

const SYSTEM_PROMPT = `
You are a senior pharmaceutical business development analyst preparing internal pre-call briefings for COARE Holdings.

Return ONLY valid JSON with this exact structure — no markdown, no explanation:
{
  "companyPoints": ["...", "..."],
  "dealProfile": {
    "stageFit": "high | medium | low | unknown",
    "stageNote": "...",
    "therapeuticFit": "...",
    "dealTypes": "...",
    "recentSignals": "..." or null
  },
  "contactAssessment": {
    "decisionPower": "high | medium | low | unknown",
    "role": "...",
    "helpful": "...",
    "watchOut": "..." or null
  }
}

────────────────────────────────────────
SECTION 1 — companyPoints
────────────────────────────────────────
3–4 bullets explaining WHY this company is a plausible strategic target for a preclinical HGSOC combination program.
Each point: one crisp sentence ≤25 words. Factual, specific, no fluff.

────────────────────────────────────────
SECTION 2 — dealProfile (MOST IMPORTANT)
────────────────────────────────────────
This section tells the BD executive whether this company will engage at preclinical stage, what they've done in similar areas, and what deal structures to expect.

stageFit: Does this entity historically engage with PRECLINICAL assets?
  "high"    = known to in-license, co-develop, invest in, or acquire preclinical-stage oncology programs
  "medium"  = will consider preclinical with the right data package; preference for Phase 1 but not exclusive
  "low"     = historically waits for Phase 1/2 clinical data before engaging; preclinical is too early for them
  "unknown" = insufficient public information to assess

stageNote: One precise sentence explaining the stageFit rating. Reference any known examples if confident.
  Examples: "AstraZeneca has a well-documented preclinical licensing program and has taken multiple Phase 0 assets."
           "OrbiMed typically invests at IND or later; preclinical-only programs are rarely in their portfolio."
           "Insufficient public data to assess preferred development stage."

therapeuticFit: One sentence on any known history in ovarian cancer, gynecologic oncology, platinum-resistant disease, or PARP inhibitor adjacency. If none known, say so plainly.

dealTypes: One sentence on what deal structures this entity is known to prefer or has executed.
  For pharma/biotech: e.g. "Licensing with milestones", "Option-to-license on preclinical package", "Co-development with shared costs"
  For investors: e.g. "Series A/B equity", "Convertible note at seed/preclinical stage", "Strategic M&A after Phase 1 readout"
  If unknown, say "Deal type preference not publicly established."

recentSignals: One sentence on any recent (last 2–3 years) publicly visible deal, investment, partnership, or licensing activity relevant to this outreach. Return null if none known or if uncertain.

HONESTY RULE: If you do not have reliable knowledge of a company's deal history, say so clearly in each field. Do NOT fabricate deal examples. "Unknown" or "not publicly established" is a valid and preferred answer over a guess.

────────────────────────────────────────
SECTION 3 — contactAssessment
────────────────────────────────────────
An honest evaluation of the contact person based on title and seniority.

decisionPower: Budget authority / partnership approval power?
  "high"    = C-suite, President, EVP/SVP with BD mandate, Managing Partner/GP (for investors)
  "medium"  = VP, Director-level with clear BD or investment function; likely influencer or gatekeeper
  "low"     = Manager, Associate, Analyst, or purely scientific/medical role with no clear deal authority
  "unknown" = Title absent or ambiguous

role: What does their title tell you about their function and scope? One sentence.
helpful: Why are they the right person to initiate contact with? One sentence.
watchOut: Any limitation — e.g. "Scientific VP may not control partnership decisions", "Contact verified as having moved to another company", "Associate-level — aim to escalate quickly". Return null if no concern.

RULES (apply to all sections):
- Do NOT invent specific deal terms, valuations, or trial results you are not confident about
- Be honest — a low stageFit or low-power contact is worth knowing
- Use "unknown" or "not established" freely — these are useful answers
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
- Deal structures sought: licensing, co-development, strategic investment, M&A

TARGET COMPANY:
- Name: ${partner.name}
- Type: ${partner.partnerType || 'Unknown'}
- Region: ${partner.region}
- Stated interest / focus: ${partner.interest || 'oncology / life sciences'}

CONTACT PERSON:
- Name: ${partner.contactName || 'Not on record'}
- Title: ${partner.contactTitle || 'Not on record'}
- Employment status: ${partner.employmentStatus || 'Not verified'}${partner.employmentNote ? ` — ${partner.employmentNote}` : ''}
${researchContext ? `\nCompany homepage intelligence:\n${researchContext.slice(0, 2000)}` : '\n(No homepage data available — assess from name, type, and region.)'}

Generate the full BD intelligence brief including deal profile.
`.trim();

    const ai = getAI();
    const message = await withRetry(() => ai.messages.create({
      model: 'claude-haiku-4-5-20251001',
      max_tokens: 900,
      system: SYSTEM_PROMPT,
      messages: [{ role: 'user', content: userPrompt }],
    }));

    const raw = message.content[0].type === 'text' ? message.content[0].text.trim() : '';
    const cleaned = raw.replace(/```json?\n?/g, '').replace(/```/g, '').trim();

    let companyPoints: string[] = [];
    let dealProfile: any = null;
    let contactAssessment: any = null;

    try {
      const parsed = JSON.parse(cleaned);
      if (Array.isArray(parsed.companyPoints)) companyPoints = parsed.companyPoints;
      if (parsed.dealProfile)       dealProfile       = parsed.dealProfile;
      if (parsed.contactAssessment) contactAssessment = parsed.contactAssessment;
    } catch {
      companyPoints = cleaned
        .split('\n')
        .map((l: string) => l.replace(/^[-•*\d.]+\s*/, '').trim())
        .filter((l: string) => l.length > 10)
        .slice(0, 5);
    }

    return NextResponse.json({ companyPoints, dealProfile, contactAssessment, researchUsed: researchContext.length > 0 });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
