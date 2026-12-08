import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { sendOutreachEmail } from '@/lib/mail';

export const dynamic = 'force-dynamic';

const VALID_ACTIONS = ['APPROVE', 'REJECT', 'MARK_REPLIED', 'MARK_NOT_INTERESTED', 'MARK_DNC'];

export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const { action } = await req.json();

  if (!VALID_ACTIONS.includes(action)) {
    return NextResponse.json({ error: `action must be one of: ${VALID_ACTIONS.join(', ')}` }, { status: 400 });
  }

  const draft = await db.draft.findUnique({ where: { id: params.id }, include: { Partner: true } });
  if (!draft) return NextResponse.json({ error: 'Draft not found' }, { status: 404 });

  const now = new Date();

  // ── Response tracking (works on any draft) ─────────────────────────────
  if (action === 'MARK_REPLIED') {
    await db.partner.update({ where: { id: draft.partnerId }, data: { status: 'REPLIED' } });
    return NextResponse.json({ ok: true, partnerStatus: 'REPLIED' });
  }
  if (action === 'MARK_NOT_INTERESTED') {
    await db.partner.update({ where: { id: draft.partnerId }, data: { status: 'NOT_INTERESTED' } });
    return NextResponse.json({ ok: true, partnerStatus: 'NOT_INTERESTED' });
  }
  if (action === 'MARK_DNC') {
    await db.partner.update({ where: { id: draft.partnerId }, data: { status: 'DNC' } });
    return NextResponse.json({ ok: true, partnerStatus: 'DNC' });
  }

  // ── Approve / Reject require PENDING status ────────────────────────────
  if (draft.status !== 'PENDING') {
    return NextResponse.json({ error: 'Draft already reviewed' }, { status: 409 });
  }

  if (action === 'REJECT') {
    const updated = await db.draft.update({
      where: { id: params.id },
      data: { status: 'REJECTED', reviewedAt: now },
    });
    return NextResponse.json(updated);
  }

  // ── APPROVE: send the email ──────────────────────────────────────────────
  const recipientEmail = draft.recipientEmail ?? draft.Partner?.contactEmail;
  const recipientName  = draft.recipientName  ?? draft.Partner?.contactName;
  const subject        = draft.subject ?? 'BD Opportunity | COARE Holdings';

  if (!recipientEmail) {
    return NextResponse.json(
      { error: 'No recipient email on file — cannot send' },
      { status: 422 }
    );
  }

  try {
    await sendOutreachEmail({ to: recipientEmail, subject, body: draft.body });
  } catch (err) {
    console.error('Send failed:', err);
    return NextResponse.json({ error: 'Email send failed', detail: String(err) }, { status: 502 });
  }

  const updated = await db.draft.update({
    where: { id: params.id },
    data: { status: 'SENT', reviewedAt: now, sentAt: now },
  });

  // Update partner
  const partnerUpdates: Record<string, unknown> = { lastContactAt: now };

  if (draft.sequence === 1) {
    // First outreach sent — schedule follow-up
    partnerUpdates.status = 'ACTIVE';
    if (!draft.Partner?.firstSentAt) {
      partnerUpdates.firstSentAt = now;
      const followUpDate = new Date(now);
      followUpDate.setDate(followUpDate.getDate() + 28);
      partnerUpdates.followUpDue = followUpDate;
    }
  } else if (draft.sequence >= 2) {
    // Follow-up sent — sequence complete, no more automated touches
    partnerUpdates.status = 'COMPLETED';
    partnerUpdates.followUpDue = null;
  }

  await db.partner.update({ where: { id: draft.partnerId }, data: partnerUpdates });
  await db.message.create({
    data: {
      partnerId: draft.partnerId,
      direction: 'OUTBOUND',
      body: `[Sent to ${recipientName ?? recipientEmail}]\n\n${draft.body}`,
    },
  });

  return NextResponse.json(updated);
}
