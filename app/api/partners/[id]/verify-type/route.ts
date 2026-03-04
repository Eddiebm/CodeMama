import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { getAI, withRetry } from '@/lib/ai';
import { researchCompany } from '@/lib/researcher';

export const dynamic = 'force-dynamic';

type DetectedType = 'PHARMA' | 'BIOTECH' | 'INVESTOR' | 'OTHER';

const SYSTEM_PROMPT = `
You are a pharmaceutical industry entity classifier with deep knowledge of the global biopharma and investment landscape.

Classify companies into exactly one of four categories:

PHARMA   — Large, established pharmaceutical company. Has marketed products, significant revenue, commercial infrastructure.
           Examples: Pfizer, Novartis, Roche, AstraZeneca, Daiichi Sankyo, Takeda, Merck, GSK, Sanofi, Eli Lilly, BMS, J&J/Janssen, Bayer, Boehringer Ingelheim

BIOTECH  — Biotechnology or biopharma company. Typically development-stage or mid-cap with pipeline focus.
           Examples: Seagen, Agios, Blueprint Medicines, Genmab, Merus, Relay Therapeutics, Turning Point

INVESTOR — Venture capital, private equity, family office, hedge fund, sovereign wealth fund, or investment firm.
           The primary business is allocating capital, not developing drugs.
           Examples: OrbiMed, RTW Investments, Sofinnova, RA Capital, Syncona, Decheng Capital, Perceptive Advisors, Rock Springs Capital

OTHER    — Academic institution, CRO, non-profit, government body, or entity that does not fit the above three.

INSTRUCTIONS:
1. Read the company name and any homepage content carefully
2. Focus on: what does this entity primarily DO? Allocate capital, develop drugs, manufacture, or other?
3. Return ONLY valid JSON — no explanation, no markdown:
{"type":"PHARMA","confidence":"high","reasoning":"One short sentence"}

Confidence levels: "high" | "medium" | "low"
`.trim();

export async function POST(
  _req: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const partner = await db.partner.findUnique({ where: { id: params.id } });
    if (!partner) return NextResponse.json({ error: 'Partner not found' }, { status: 404 });

    // Fetch company homepage for real-world context
    const researchContext = await researchCompany(partner.name);

    const userPrompt = `
Company name: ${partner.name}
Current classification in our system: ${partner.partnerType || 'UNKNOWN'}
${researchContext ? `\nHomepage content:\n${researchContext.slice(0, 2000)}` : '\n(No homepage content available — classify from name alone.)'}

Classify this entity.
`.trim();

    const ai = getAI();
    const message = await withRetry(() => ai.messages.create({
      model: 'claude-haiku-4-5-20251001',
      max_tokens: 256,
      system: SYSTEM_PROMPT,
      messages: [{ role: 'user', content: userPrompt }],
    }));

    const raw = message.content[0].type === 'text' ? message.content[0].text.trim() : '';
    const cleaned = raw.replace(/```json?\n?/g, '').replace(/```/g, '').trim();

    let detectedType: DetectedType = 'OTHER';
    let confidence = 'low';
    let reasoning = 'Classification could not be determined.';

    try {
      const parsed = JSON.parse(cleaned);
      if (['PHARMA', 'BIOTECH', 'INVESTOR', 'OTHER'].includes(parsed.type)) {
        detectedType  = parsed.type;
        confidence    = parsed.confidence || 'medium';
        reasoning     = parsed.reasoning  || '';
      }
    } catch {
      // Fallback: attempt regex extraction
      const typeMatch = cleaned.match(/"type"\s*:\s*"([A-Z]+)"/);
      if (typeMatch && ['PHARMA', 'BIOTECH', 'INVESTOR', 'OTHER'].includes(typeMatch[1])) {
        detectedType = typeMatch[1] as DetectedType;
      }
    }

    const storedType = (partner.partnerType || 'PHARMA') as DetectedType;
    const mismatch   = detectedType !== storedType;

    return NextResponse.json({
      detectedType,
      storedType,
      mismatch,
      confidence,
      reasoning,
      researchUsed: researchContext.length > 0,
    });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
