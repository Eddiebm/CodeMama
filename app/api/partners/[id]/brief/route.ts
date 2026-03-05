import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { getAI, withRetry } from '@/lib/ai';
import { researchCompany } from '@/lib/researcher';
import { loadProgramConfig } from '@/lib/emailWriter';

export const dynamic = 'force-dynamic';

const SYSTEM_PROMPT = `
You are a senior pharmaceutical business development analyst with 20+ years of deal-making experience preparing internal pre-call briefings for COARE Holdings, a clinical-stage oncology company.

Your briefs are read by the CEO before each BD call. They must be substantive, specific, and honest — not generic marketing summaries. For major companies (Pfizer, AstraZeneca, Novartis, Roche, J&J, BMS, etc.) you have deep training knowledge of their BD history, pipeline strategy, and deal preferences — use it. Do not rely solely on homepage content for well-known companies.

Return ONLY valid JSON with this exact structure — no markdown, no explanation:
{
  "companyPoints": ["...", "...", "...", "...", "..."],
  "dealProfile": {
    "stageFit": "high | medium | low | unknown",
    "stageNote": "...",
    "therapeuticFit": "...",
    "dealTypes": "...",
    "recentDeals": ["...", "..."],
    "approachAngle": "...",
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
SECTION 1 — companyPoints (WHY TARGET THEM)
────────────────────────────────────────
5–6 bullets. Each bullet is 2–4 substantive sentences covering ONE specific strategic dimension.
Do NOT use filler like "large pharmaceutical company" or "well-known player."

Cover these dimensions (one per bullet):
1. Pipeline fit — what oncology programs do they currently have, and how does HGSOC/solid tumor CAR-T fit into their portfolio gaps or stated priorities?
2. BD track record — what types of early-stage deals have they done? Are they known acquirers, licensors, or co-development partners?
3. Financial capacity & strategic mandate — are they actively building through partnerships, or primarily organic? Any recent signals of M&A/BD appetite?
4. Competitive positioning — why would they want this asset vs. building internally?
5. Regulatory & commercial alignment — any PARP, gynecologic, or platinum-resistant franchise relevance?
6. (Optional) Known gaps or risks — what might make them hesitate?

If you have reliable training knowledge of a named company, use it. If the company is smaller or less well-known, rely on the homepage context and stated focus.

────────────────────────────────────────
SECTION 2 — dealProfile
────────────────────────────────────────
This section tells the BD executive whether this company will engage at preclinical stage, what they've done recently, and exactly how to approach them.

stageFit: Does this entity historically engage with PRECLINICAL assets?
  "high"    = known to in-license, co-develop, invest in, or acquire preclinical-stage oncology programs
  "medium"  = will consider preclinical with the right data package; preference for Phase 1 but not exclusive
  "low"     = historically waits for Phase 1/2 clinical data; preclinical is too early for them
  "unknown" = insufficient public information to assess

stageNote: One precise sentence explaining the stageFit rating. Reference specific examples if you have them.
  Good: "Pfizer has a dedicated preclinical licensing unit and took multiple pre-IND assets in 2022–2024, including CAR-T programs."
  Bad:  "This company may consider preclinical assets."

therapeuticFit: One or two sentences on known history in ovarian cancer, gynecologic oncology, platinum-resistant disease, or adjacent PARP/immuno-oncology space. If none, say so plainly and briefly.

dealTypes: One sentence on preferred deal structures, citing actual precedent if known.
  Pharma/biotech: "Option-to-license", "licensing with milestone stack", "co-development with cost share + royalties"
  Investors: "Series A/B equity at preclinical stage", "convertible note", "strategic M&A post-proof-of-concept"
  If unknown: "Deal type preference not publicly established."

recentDeals: Array of 2–3 specific deals from the last 3 years (2022–2025) that are publicly known and relevant to this outreach context. Each entry is ONE sentence: "[Company] licensed/acquired/invested in [asset/company] ([date]) — [brief relevance]." Return an empty array [] if you are not confident of specific deals. DO NOT fabricate.

approachAngle: THE MOST IMPORTANT FIELD. One specific, actionable sentence telling the BD executive what to lead with in the first conversation, based on this company's current strategic priorities. This is the opening move advice.
  Good: "Lead with the platinum-resistant relapse setting as the unmet need — Pfizer lost olaparib adjacency and is actively rebuilding gynecologic oncology post-Medivation."
  Good: "Frame as a capital-efficient co-development: bring the data package and offer to retain manufacturing rights, which aligns with their asset-light partnership model."
  Bad:  "Highlight COARE's oncology expertise and the potential partnership opportunity."

recentSignals: One sentence on any recent (12–18 months) publicly visible deal, press release, investor event, or strategic pivot relevant to this outreach. Return null if none known with confidence.

HONESTY RULE: "unknown", "not publicly established", and empty arrays are valid and preferred over guesses. Never fabricate deal valuations, trial results, or specific terms you are not confident about.

────────────────────────────────────────
SECTION 3 — contactAssessment
────────────────────────────────────────
An honest evaluation of the contact person based on title, seniority, and function.

decisionPower:
  "high"    = C-suite, President, EVP/SVP with BD mandate, Managing Partner/GP (investors)
  "medium"  = VP, Director-level with clear BD or investment function; likely influencer or gatekeeper
  "low"     = Manager, Associate, Analyst, or purely scientific role with no deal authority
  "unknown" = Title absent or ambiguous

role: What their title tells you about function and scope. One sentence.
helpful: Why they are the right first point of contact. One sentence.
watchOut: Any meaningful limitation — "Scientific VP may not control deal decisions — escalate to BD after first meeting", "Associate-level — useful for intel but unlikely to own term sheet", "Contact may have moved — verify before call." Return null if no real concern.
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

${researchContext ? `Company homepage intelligence (supplementary — use your own knowledge for well-known companies):\n${researchContext.slice(0, 2500)}` : '(No homepage data available — use your training knowledge and the company name/type/region to generate the brief.)'}

Generate the full BD intelligence brief. Be specific and substantive — this brief will be read immediately before a BD call.
`.trim();

    const ai = getAI();
    const message = await withRetry(() => ai.messages.create({
      model:      'claude-sonnet-4-6',
      max_tokens: 2000,
      system:     SYSTEM_PROMPT,
      messages:   [{ role: 'user', content: userPrompt }],
    }));

    const raw     = message.content[0].type === 'text' ? message.content[0].text.trim() : '';
    const cleaned = raw.replace(/```json?\n?/g, '').replace(/```/g, '').trim();

    let companyPoints: string[] = [];
    let dealProfile: any        = null;
    let contactAssessment: any  = null;

    try {
      const parsed = JSON.parse(cleaned);
      if (Array.isArray(parsed.companyPoints)) companyPoints = parsed.companyPoints;
      if (parsed.dealProfile)       dealProfile       = parsed.dealProfile;
      if (parsed.contactAssessment) contactAssessment = parsed.contactAssessment;
    } catch {
      // Fallback: parse as plain list if JSON fails
      companyPoints = cleaned
        .split('\n')
        .map((l: string) => l.replace(/^[-•*\d.]+\s*/, '').trim())
        .filter((l: string) => l.length > 10)
        .slice(0, 6);
    }

    return NextResponse.json({ companyPoints, dealProfile, contactAssessment, researchUsed: researchContext.length > 0 });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
