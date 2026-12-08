/**
 * POST /api/automate
 * Daily outreach automation — runs across ALL active programs.
 * Called by Vercel Cron every weekday at 7am. Can also be triggered manually.
 *
 * Auth: AUTOMATION_SECRET header (Bearer or x-automation-secret)
 * Optional body: { programId: "..." } to run for one program only
 */

import { NextRequest, NextResponse } from 'next/server';
import { selectPartnersForToday } from '@/lib/selector';
import { researchCompany } from '@/lib/researcher';
import { generateOutreachEmail, generateFollowUpEmail } from '@/lib/emailWriter';
import { db } from '@/lib/db';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

function isAuthorized(req: NextRequest): boolean {
  const secret = process.env.AUTOMATION_SECRET;
  if (!secret) return process.env.NODE_ENV === 'development';
  const header = req.headers.get('authorization') ?? '';
  const custom = req.headers.get('x-automation-secret') ?? '';
  return header === `Bearer ${secret}` || custom === secret;
}

async function runForProgram(programId: string) {
  const { followUps, fresh } = await selectPartnersForToday(programId);
  const all = [...followUps, ...fresh];
  const results = [];

  for (const partner of all) {
    try {
      const researchCtx = await researchCompany(partner.name);

      const emailArgs = [
        {
          name: partner.name,
          region: partner.region as 'US' | 'EU' | 'CN',
          interest: partner.interest,
          contactName: partner.recipientName,
          contactTitle: partner.recipientTitle,
          partnerType: partner.partnerType,
        },
      ] as const;

      let email: { subject: string; body: string };
      if (partner.sequence === 1) {
        email = await generateOutreachEmail(emailArgs[0], researchCtx, { previousOutreachCount: 0 }, programId);
      } else {
        email = await generateFollowUpEmail(emailArgs[0], 28, 1, { previousOutreachCount: 1 }, programId);
      }

      await db.draft.create({
        data: {
          partnerId:      partner.id,
          programId,
          region:         partner.region,
          category:       partner.sequence === 1 ? 'OUTREACH' : 'FOLLOWUP',
          subject:        email.subject,
          body:           email.body,
          status:         'PENDING',
          sequence:       partner.sequence,
          recipientName:  partner.recipientName,
          recipientEmail: partner.recipientEmail,
        },
      });

      if (partner.sequence === 2 && partner.recipientEmail !== partner.contactEmail) {
        await db.partner.update({
          where: { id: partner.id },
          data: {
            contact2Name:  partner.recipientName,
            contact2Email: partner.recipientEmail,
            contact2Title: partner.recipientTitle,
          },
        });
      }

      results.push({ name: partner.name, sequence: partner.sequence, status: 'drafted' });
    } catch (err) {
      console.error(`[automate] Failed for ${partner.name}:`, err);
      results.push({ name: partner.name, sequence: partner.sequence, status: `error: ${String(err)}` });
    }
  }

  return results;
}

export async function POST(req: NextRequest) {
  if (!isAuthorized(req)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const body = await req.json().catch(() => ({}));
  const targetProgramId = body?.programId ?? null;

  // Get active programs to run
  const programs = await db.program.findMany({
    where: targetProgramId
      ? { id: targetProgramId, active: true }
      : { active: true },
  });

  if (programs.length === 0) {
    return NextResponse.json({ message: 'No active programs', drafted: 0 });
  }

  const summary: Record<string, { drafted: number; errors: number }> = {};

  for (const program of programs) {
    const results = await runForProgram(program.id);
    summary[program.name] = {
      drafted: results.filter(r => r.status === 'drafted').length,
      errors:  results.filter(r => r.status.startsWith('error')).length,
    };
  }

  const totalDrafted = Object.values(summary).reduce((n, s) => n + s.drafted, 0);
  return NextResponse.json({ drafted: totalDrafted, programs: summary });
}
