'use client';

import { useEffect, useState, useCallback } from 'react';
import { useParams } from 'next/navigation';

interface NewsItem {
  title: string;
  link: string;
  pubDate: string;
  source: string;
  snippet: string;
}

function timeAgo(isoDate: string): string {
  const diff = Date.now() - new Date(isoDate).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 60)  return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24)   return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

type PartnerType = 'PHARMA' | 'BIOTECH' | 'INVESTOR' | 'OTHER';

interface Partner {
  id: string;
  name: string;
  region: string;
  status: string;
  interest: string;
  partnerType: PartnerType;
  humanRequired: boolean;
  contactName?: string;
  contactEmail?: string;
  contactTitle?: string;
  lastContactAt?: string;
  employmentCheckedAt?: string;
  employmentStatus?: string;
  employmentNote?: string;
  messages: { id: string; direction: string; body: string; createdAt: string }[];
  drafts: { id: string; category: string; subject?: string; body: string; status: string; createdAt: string; sentAt?: string }[];
}

const TYPE_META: Record<PartnerType, { label: string; color: string; bg: string; description: string }> = {
  PHARMA:   { label: 'Pharma',    color: '#000', bg: '#f0f0f0', description: 'BD/licensing-focused email — therapeutic alignment & pipeline fit' },
  BIOTECH:  { label: 'Biotech',   color: '#000', bg: '#f0f0f0', description: 'BD/licensing-focused email — therapeutic alignment & pipeline fit' },
  INVESTOR: { label: 'Investor',  color: '#000', bg: '#f0f0f0', description: 'VC/investor-focused email — market opportunity, milestones & capital efficiency' },
  OTHER:    { label: 'Other',     color: '#555', bg: '#f4f4f4', description: 'Standard outreach email' },
};

type EmailStatus = 'UNCHECKED' | 'VALID' | 'INVALID' | 'NO_EMAIL' | 'CHECKING';

// ---- Pipeline stage helpers ----------------------------------------------

type PipelineStage = 'NOT_STARTED' | 'AWAITING' | 'FOLLOW_UP_DUE' | 'RESPONDED' | 'DONE' | 'OPT_OUT';

const FOLLOW_UP_DAYS: Record<string, number> = { CN: 14, EU: 7, US: 7 };

function computePipelineStage(partner: Partner): PipelineStage {
  if (partner.status === 'DONE')    return 'DONE';
  if (partner.status === 'OPT_OUT') return 'OPT_OUT';

  const hasInbound = partner.messages.some(m => m.direction === 'INBOUND');
  if (hasInbound) return 'RESPONDED';

  const sentDrafts = partner.drafts.filter(d => d.status === 'SENT' && d.sentAt);
  if (sentDrafts.length === 0) return 'NOT_STARTED';

  const lastSent = sentDrafts.reduce((max, d) => d.sentAt! > max ? d.sentAt! : max, sentDrafts[0].sentAt!);
  const daysSince = (Date.now() - new Date(lastSent).getTime()) / (1000 * 60 * 60 * 24);
  const threshold = FOLLOW_UP_DAYS[partner.region] ?? 7;
  return daysSince >= threshold ? 'FOLLOW_UP_DUE' : 'AWAITING';
}

function daysSinceLastSent(partner: Partner): number {
  const sent = partner.drafts.filter(d => d.status === 'SENT' && d.sentAt);
  if (!sent.length) return 0;
  const last = sent.reduce((max, d) => d.sentAt! > max ? d.sentAt! : max, sent[0].sentAt!);
  return Math.floor((Date.now() - new Date(last).getTime()) / (1000 * 60 * 60 * 24));
}

const STAGE_META: Record<PipelineStage, { label: string; color: string; bg: string; border: string; icon: string }> = {
  NOT_STARTED:   { label: 'Not Started',    icon: '🆕', color: '#555',  bg: '#f5f5f5', border: '#ddd' },
  AWAITING:      { label: 'Awaiting Reply', icon: '📤', color: '#444',  bg: '#f5f5f5', border: '#ccc' },
  FOLLOW_UP_DUE: { label: 'Follow-up Due',  icon: '⏰', color: '#111',  bg: '#f0f0f0', border: '#bbb' },
  RESPONDED:     { label: 'Responded',      icon: '💬', color: '#000',  bg: '#efefef', border: '#ccc' },
  DONE:          { label: 'Done',           icon: '✅', color: '#777',  bg: '#f9f9f9', border: '#ddd' },
  OPT_OUT:       { label: 'Opted Out',      icon: '🚫', color: '#c00',  bg: '#fff0f0', border: '#f0aaaa' },
};

export default function PartnerDetail() {
  const { id } = useParams<{ id: string }>();
  const [partner, setPartner] = useState<Partner | null>(null);
  const [emailStatus, setEmailStatus] = useState<EmailStatus>('UNCHECKED');
  const [emailStatusReason, setEmailStatusReason] = useState('');

  // Outreach state
  const [generating, setGenerating] = useState(false);
  const [activeDraft, setActiveDraft] = useState<{ draftId: string; subject: string; body: string; draftType?: string } | null>(null);
  const [editedSubject, setEditedSubject] = useState('');
  const [editedBody, setEditedBody] = useState('');
  const [includeDeck, setIncludeDeck] = useState(true);
  const [sending, setSending] = useState(false);
  const [sentMessage, setSentMessage] = useState('');
  const [error, setError] = useState('');
  const [typeChanging, setTypeChanging] = useState(false);

  // Follow-up state
  const [followUpGenerating, setFollowUpGenerating] = useState(false);
  const [logResponseNote, setLogResponseNote]       = useState('');
  const [logResponseOpen, setLogResponseOpen]       = useState(false);
  const [loggingResponse, setLoggingResponse]       = useState(false);

  // Employment verification state
  const [verifying, setVerifying]       = useState(false);
  const [verifyResult, setVerifyResult] = useState<any>(null);

  // Type verification state
  const [typeVerifying, setTypeVerifying]     = useState(false);
  const [typeVerifyResult, setTypeVerifyResult] = useState<{
    detectedType: PartnerType; storedType: PartnerType;
    mismatch: boolean; confidence: string; reasoning: string;
  } | null>(null);

  // Intelligence brief state
  const [briefLoading, setBriefLoading]   = useState(false);
  const [briefPoints, setBriefPoints]     = useState<string[]>([]);
  const [briefDeal, setBriefDeal]         = useState<{
    stageFit: string; stageNote: string; therapeuticFit: string; dealTypes: string;
    recentDeals: string[]; approachAngle: string | null; recentSignals: string | null;
  } | null>(null);
  const [briefContact, setBriefContact]   = useState<{
    decisionPower: string; role: string; helpful: string; watchOut: string | null;
  } | null>(null);
  const [briefOpen, setBriefOpen]         = useState(false);
  const [briefError, setBriefError]       = useState('');

  // News state
  const [newsItems, setNewsItems]   = useState<NewsItem[]>([]);
  const [newsLoading, setNewsLoading] = useState(false);
  const [newsLoaded, setNewsLoaded] = useState(false);
  const [newsError, setNewsError]   = useState('');

  useEffect(() => {
    if (id) fetchPartner();
  }, [id]);

  async function fetchPartner() {
    const res = await fetch(`/api/partners/${id}`);
    if (res.ok) {
      const data = await res.json();
      setPartner(data);
    }
  }

  async function changeType(newType: PartnerType) {
    setTypeChanging(true);
    await fetch(`/api/partners/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ partnerType: newType }),
    });
    await fetchPartner();
    setTypeChanging(false);
  }

  async function verifyType() {
    setTypeVerifying(true);
    setTypeVerifyResult(null);
    try {
      const res = await fetch(`/api/partners/${id}/verify-type`, { method: 'POST' });
      const data = await res.json();
      if (res.ok) setTypeVerifyResult(data);
    } finally {
      setTypeVerifying(false);
    }
  }

  async function applyDetectedType() {
    if (!typeVerifyResult) return;
    await changeType(typeVerifyResult.detectedType);
    setTypeVerifyResult(null);
  }

  async function fetchBrief() {
    setBriefLoading(true);
    setBriefError('');
    setBriefOpen(true);
    try {
      const res = await fetch(`/api/partners/${id}/brief`, { method: 'POST' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to generate brief');
      setBriefPoints(data.companyPoints || data.points || []);
      setBriefDeal(data.dealProfile || null);
      setBriefContact(data.contactAssessment || null);
    } catch (e: any) {
      setBriefError(e.message);
    } finally {
      setBriefLoading(false);
    }
  }

  async function checkEmail() {
    setEmailStatus('CHECKING');
    setEmailStatusReason('');
    const res = await fetch(`/api/partners/${id}/validate-email`, { method: 'POST' });
    const data = await res.json();
    setEmailStatus(data.status || 'INVALID');
    setEmailStatusReason(data.reason || '');
  }

  async function generateEmail() {
    setGenerating(true);
    setError('');
    setActiveDraft(null);
    setSentMessage('');
    try {
      const res = await fetch(`/api/partners/${id}/generate`, { method: 'POST' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Generation failed');
      setActiveDraft({ draftId: data.draftId, subject: data.subject, body: data.body });
      setEditedSubject(data.subject);
      setEditedBody(data.body);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setGenerating(false);
    }
  }

  async function sendEmail() {
    if (!activeDraft) return;
    setSending(true);
    setError('');
    try {
      const res = await fetch(`/api/partners/${id}/send`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ draftId: activeDraft.draftId, includeDeck, subject: editedSubject, body: editedBody }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Send failed');
      setSentMessage(`✅ Email sent to ${partner?.contactEmail}`);
      setActiveDraft(null);
      fetchPartner();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setSending(false);
    }
  }

  async function generateNudge() {
    if (!partner) return;
    setFollowUpGenerating(true);
    setError('');
    setActiveDraft(null);
    setSentMessage('');
    try {
      const days = daysSinceLastSent(partner);
      const res = await fetch(`/api/partners/${id}/follow-up`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'nudge', daysSince: days }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setActiveDraft({ draftId: data.draftId, subject: data.subject, body: data.body, draftType: 'nudge' });
      setEditedSubject(data.subject);
      setEditedBody(data.body);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setFollowUpGenerating(false);
    }
  }

  async function generateAdvance() {
    if (!partner) return;
    setFollowUpGenerating(true);
    setError('');
    setActiveDraft(null);
    setSentMessage('');
    try {
      const lastInbound = partner.messages.filter(m => m.direction === 'INBOUND').slice(-1)[0];
      const responseNote = lastInbound?.body || 'They expressed interest in learning more.';
      const res = await fetch(`/api/partners/${id}/follow-up`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'advance', responseNote }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setActiveDraft({ draftId: data.draftId, subject: data.subject, body: data.body, draftType: 'advance' });
      setEditedSubject(data.subject);
      setEditedBody(data.body);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setFollowUpGenerating(false);
    }
  }

  async function logResponse() {
    setLoggingResponse(true);
    try {
      const res = await fetch(`/api/partners/${id}/log-response`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ note: logResponseNote || 'Response received (logged manually)' }),
      });
      if (!res.ok) throw new Error('Failed to log response');
      setLogResponseNote('');
      setLogResponseOpen(false);
      fetchPartner();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoggingResponse(false);
    }
  }

  async function loadNews() {
    if (!partner) return;
    setNewsLoading(true);
    setNewsError('');
    try {
      const res = await fetch(`/api/news?type=company&name=${encodeURIComponent(partner.name)}&max=6`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setNewsItems(data.items || []);
      setNewsLoaded(true);
    } catch (e: any) {
      setNewsError(e.message);
    } finally {
      setNewsLoading(false);
    }
  }

  async function verifyEmployment() {
    setVerifying(true);
    setVerifyResult(null);
    try {
      const res = await fetch(`/api/partners/${id}/verify-employment`, { method: 'POST' });
      const data = await res.json();
      setVerifyResult(data);
      fetchPartner(); // reload to show stored result
    } catch (e: any) {
      setVerifyResult({ error: e.message });
    } finally {
      setVerifying(false);
    }
  }

  async function discardDraft() {
    if (!activeDraft) return;
    await fetch(`/api/drafts/${activeDraft.draftId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'REJECT' }),
    });
    setActiveDraft(null);
    setError('');
  }

  if (!partner) return <p style={{ padding: '2rem', fontFamily: 'system-ui, sans-serif' }}>Loading…</p>;

  const pType = (partner.partnerType || 'PHARMA') as PartnerType;
  const typeMeta = TYPE_META[pType];

  const emailBadge: Record<EmailStatus, { label: string; color: string }> = {
    UNCHECKED: { label: '⚪ Not checked', color: '#888' },
    CHECKING:  { label: '🔄 Checking…',   color: '#888' },
    VALID:     { label: '✅ Valid',         color: '#333' },
    INVALID:   { label: '❌ Invalid',       color: '#c00' },
    NO_EMAIL:  { label: '⚠️ No email',     color: '#555' },
  };

  const canSend = emailStatus === 'VALID' && !!activeDraft && !sending;
  const alreadySent = partner.drafts.some(d => d.category === 'OUTREACH' && d.status === 'SENT');
  const alreadySentDate = (() => {
    const sent = partner.drafts
      .filter(d => d.category === 'OUTREACH' && d.status === 'SENT' && d.sentAt)
      .sort((a, b) => (b.sentAt! > a.sentAt! ? 1 : -1));
    return sent[0]?.sentAt ?? null;
  })();

  return (
    <main style={{ padding: '2rem', maxWidth: '780px', margin: '0 auto', fontFamily: 'system-ui, sans-serif', background: '#f5f5f5', minHeight: '100vh' }}>
      <a href="/partners" style={{ fontSize: '0.88rem', color: '#555', textDecoration: 'none' }}>← Back to Partners</a>

      <h1 style={{ marginTop: '0.75rem', marginBottom: '0.25rem', fontSize: '1.5rem', color: '#000' }}>{partner.name}</h1>
      <p style={{ color: '#555', margin: '0 0 0.5rem', fontSize: '0.9rem' }}>
        Region: <strong>{partner.region}</strong> &nbsp;·&nbsp; Status: <strong>{partner.status}</strong>
        {partner.lastContactAt && (
          <span> &nbsp;·&nbsp; Last contact: {new Date(partner.lastContactAt).toLocaleDateString()}</span>
        )}
      </p>
      {/* Partner Type Badge + Selector */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', margin: '0.6rem 0 0.25rem', flexWrap: 'wrap' }}>
        <span style={{ fontSize: '0.78rem', color: '#666' }}>Type:</span>
        {(['PHARMA', 'BIOTECH', 'INVESTOR', 'OTHER'] as PartnerType[]).map(t => (
          <button
            key={t}
            onClick={() => changeType(t)}
            disabled={typeChanging}
            style={{
              padding: '3px 10px',
              fontSize: '0.78rem',
              fontWeight: pType === t ? 700 : 400,
              border: `1px solid ${pType === t ? '#000' : '#ccc'}`,
              borderRadius: '12px',
              background: pType === t ? '#000' : '#fff',
              color: pType === t ? '#fff' : '#777',
              cursor: typeChanging ? 'not-allowed' : 'pointer',
              transition: 'all 0.15s',
            }}
          >
            {TYPE_META[t].label}
          </button>
        ))}
        <button
          onClick={verifyType}
          disabled={typeVerifying || typeChanging}
          style={{
            padding: '3px 10px', fontSize: '0.78rem', border: '1px solid #ccc',
            borderRadius: '12px', background: '#fff', color: '#555',
            cursor: typeVerifying ? 'wait' : 'pointer', marginLeft: '0.25rem',
          }}
        >
          {typeVerifying ? '🔍 Checking…' : '🔍 Auto-detect'}
        </button>
        <span style={{ fontSize: '0.76rem', color: '#888', marginLeft: '0.25rem' }}>
          — {typeMeta.description}
        </span>
      </div>

      {/* Type mismatch alert */}
      {typeVerifyResult && typeVerifyResult.mismatch && (
        <div style={{
          margin: '0.5rem 0', padding: '0.65rem 1rem', background: '#fffbe6',
          border: '1px solid #f0c000', borderRadius: '8px', fontSize: '0.85rem',
        }}>
          <strong>⚠️ Classification mismatch</strong> — AI detected <strong>{typeVerifyResult.detectedType}</strong> (currently tagged {typeVerifyResult.storedType})
          <span style={{ color: '#666' }}> · {typeVerifyResult.confidence} confidence</span>
          <br />
          <span style={{ color: '#555' }}>{typeVerifyResult.reasoning}</span>
          <div style={{ marginTop: '0.4rem', display: 'flex', gap: '0.5rem' }}>
            <button
              onClick={applyDetectedType}
              style={{
                padding: '3px 12px', fontSize: '0.78rem', background: '#000',
                color: '#fff', border: 'none', borderRadius: '6px', cursor: 'pointer',
              }}
            >
              Apply {typeVerifyResult.detectedType}
            </button>
            <button
              onClick={() => setTypeVerifyResult(null)}
              style={{
                padding: '3px 10px', fontSize: '0.78rem', background: '#eee',
                color: '#555', border: '1px solid #ccc', borderRadius: '6px', cursor: 'pointer',
              }}
            >
              Dismiss
            </button>
          </div>
        </div>
      )}
      {typeVerifyResult && !typeVerifyResult.mismatch && (
        <div style={{
          margin: '0.5rem 0', padding: '0.5rem 1rem', background: '#f0f9f0',
          border: '1px solid #b0ddb0', borderRadius: '8px', fontSize: '0.83rem', color: '#333',
        }}>
          ✅ Classification confirmed — <strong>{typeVerifyResult.detectedType}</strong> ({typeVerifyResult.confidence} confidence). {typeVerifyResult.reasoning}
          <button onClick={() => setTypeVerifyResult(null)} style={{ marginLeft: '0.75rem', background: 'none', border: 'none', cursor: 'pointer', color: '#888', fontSize: '0.78rem' }}>✕</button>
        </div>
      )}

      {/* BD Intelligence Brief */}
      <div style={{ margin: '0.75rem 0 0.25rem' }}>
        <button
          onClick={briefOpen && briefPoints.length ? () => setBriefOpen(o => !o) : fetchBrief}
          disabled={briefLoading}
          style={{
            padding: '4px 12px', fontSize: '0.8rem', background: briefOpen ? '#000' : '#fff',
            color: briefOpen ? '#fff' : '#333', border: '1px solid #ccc',
            borderRadius: '12px', cursor: briefLoading ? 'wait' : 'pointer',
          }}
        >
          {briefLoading ? '🧠 Generating brief…' : briefOpen ? '🧠 Hide BD Brief' : '🧠 BD Intelligence Brief'}
        </button>
        {briefOpen && !briefLoading && (
          <div style={{
            marginTop: '0.5rem', padding: '0.875rem 1rem', background: '#fff',
            border: '1px solid #e5e5e5', borderRadius: '8px',
          }}>
            <div style={{ fontWeight: 600, fontSize: '0.78rem', color: '#555', marginBottom: '0.5rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
              Why target {partner.name}?
            </div>
            {briefError ? (
              <p style={{ color: '#c00', fontSize: '0.85rem', margin: 0 }}>{briefError}</p>
            ) : briefPoints.length === 0 ? (
              <p style={{ color: '#888', fontSize: '0.85rem', margin: 0 }}>No brief generated yet.</p>
            ) : (
              <>
                {/* Company rationale */}
                <ul style={{ margin: '0 0 0.75rem', paddingLeft: '1.25rem', fontSize: '0.88rem', color: '#222', lineHeight: 1.6 }}>
                  {briefPoints.map((pt, i) => <li key={i} style={{ marginBottom: '0.3rem' }}>{pt}</li>)}
                </ul>

                {/* Deal profile */}
                {briefDeal && (() => {
                  const stageMeta: Record<string, { label: string; bg: string; color: string }> = {
                    high:    { label: '🟢 Preclinical fit — HIGH',    bg: '#e6f4ea', color: '#1a6e2e' },
                    medium:  { label: '🟡 Preclinical fit — MEDIUM',  bg: '#fff8e6', color: '#7a5500' },
                    low:     { label: '🔴 Preclinical fit — LOW',     bg: '#fff0f0', color: '#c00'    },
                    unknown: { label: '⚪ Stage fit — UNKNOWN',       bg: '#f5f5f5', color: '#888'    },
                  };
                  const sm = stageMeta[briefDeal.stageFit] || stageMeta.unknown;
                  return (
                    <div style={{ borderTop: '1px solid #eee', paddingTop: '0.75rem', marginBottom: '0.75rem' }}>
                      <div style={{ fontSize: '0.72rem', fontWeight: 700, color: '#888', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '0.4rem' }}>
                        Deal Profile
                      </div>
                      <span style={{ display: 'inline-block', padding: '2px 10px', borderRadius: '10px', fontSize: '0.72rem', fontWeight: 700, background: sm.bg, color: sm.color, marginBottom: '0.5rem' }}>
                        {sm.label}
                      </span>
                      <div style={{ fontSize: '0.85rem', color: '#333', lineHeight: 1.7 }}>
                        <p style={{ margin: '0 0 0.25rem' }}><strong>Stage fit:</strong> {briefDeal.stageNote}</p>
                        <p style={{ margin: '0 0 0.25rem' }}><strong>Oncology history:</strong> {briefDeal.therapeuticFit}</p>
                        <p style={{ margin: '0 0 0.25rem' }}><strong>Deal types:</strong> {briefDeal.dealTypes}</p>

                        {/* Recent deals — new field */}
                        {Array.isArray(briefDeal.recentDeals) && briefDeal.recentDeals.length > 0 && (
                          <div style={{ margin: '0.4rem 0' }}>
                            <strong>Recent deals:</strong>
                            <ul style={{ margin: '0.3rem 0 0', paddingLeft: '1.2rem' }}>
                              {briefDeal.recentDeals.map((deal: string, i: number) => (
                                <li key={i} style={{ marginBottom: '0.2rem', color: '#333' }}>{deal}</li>
                              ))}
                            </ul>
                          </div>
                        )}

                        {/* Approach angle — new field: what to lead with */}
                        {briefDeal.approachAngle && (
                          <div style={{ margin: '0.5rem 0 0.25rem', padding: '0.6rem 0.875rem', background: '#f7f7f0', border: '1px solid #e0ddc0', borderRadius: '6px' }}>
                            <span style={{ fontSize: '0.72rem', fontWeight: 700, color: '#7a6500', textTransform: 'uppercase', letterSpacing: '0.05em' }}>🎯 Approach angle</span>
                            <p style={{ margin: '0.2rem 0 0', fontSize: '0.85rem', color: '#333', lineHeight: 1.55 }}>{briefDeal.approachAngle}</p>
                          </div>
                        )}

                        {briefDeal.recentSignals && (
                          <p style={{ margin: '0.4rem 0 0', color: '#1a5e2e' }}>📌 <strong>Recent signal:</strong> {briefDeal.recentSignals}</p>
                        )}
                      </div>
                    </div>
                  );
                })()}

                {/* Contact assessment */}
                {briefContact && (
                  <div style={{ borderTop: '1px solid #eee', paddingTop: '0.75rem' }}>
                    <div style={{ fontSize: '0.72rem', fontWeight: 700, color: '#888', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '0.4rem' }}>
                      Contact Intelligence — {partner.contactName || 'Unknown'}
                    </div>
                    <div style={{ display: 'flex', gap: '0.4rem', alignItems: 'center', marginBottom: '0.5rem' }}>
                      <span style={{
                        padding: '2px 8px', borderRadius: '10px', fontSize: '0.72rem', fontWeight: 700,
                        background: briefContact.decisionPower === 'high' ? '#e6f4ea' : briefContact.decisionPower === 'medium' ? '#fff8e6' : briefContact.decisionPower === 'low' ? '#fff0f0' : '#f5f5f5',
                        color: briefContact.decisionPower === 'high' ? '#1a6e2e' : briefContact.decisionPower === 'medium' ? '#7a5500' : briefContact.decisionPower === 'low' ? '#c00' : '#888',
                      }}>
                        {briefContact.decisionPower === 'high' ? '🟢 High authority' : briefContact.decisionPower === 'medium' ? '🟡 Mid-level' : briefContact.decisionPower === 'low' ? '🔴 Limited authority' : '⚪ Unknown'}
                      </span>
                    </div>
                    <div style={{ fontSize: '0.85rem', color: '#333', lineHeight: 1.65 }}>
                      <p style={{ margin: '0 0 0.3rem' }}><strong>Role:</strong> {briefContact.role}</p>
                      <p style={{ margin: '0 0 0.3rem' }}><strong>Why helpful:</strong> {briefContact.helpful}</p>
                      {briefContact.watchOut && (
                        <p style={{ margin: '0', color: '#c00' }}>⚠️ <strong>Watch out:</strong> {briefContact.watchOut}</p>
                      )}
                    </div>
                  </div>
                )}
              </>
            )}
            <button
              onClick={fetchBrief}
              style={{
                marginTop: '0.75rem', padding: '2px 10px', fontSize: '0.76rem',
                background: '#eee', color: '#555', border: '1px solid #ccc',
                borderRadius: '6px', cursor: 'pointer',
              }}
            >
              ↺ Refresh
            </button>
          </div>
        )}
      </div>

      {partner.humanRequired && (
        <p style={{ color: '#c00', fontWeight: 'bold', margin: '0.5rem 0' }}>⚠️ HUMAN REQUIRED — escalated</p>
      )}

      {/* Contact Card */}
      {(partner.contactName || partner.contactEmail) && (
        <div style={{ marginTop: '1rem', padding: '0.875rem 1rem', background: '#fff', border: '1px solid #e5e5e5', borderRadius: '8px', minWidth: '300px' }}>
          <div style={{ fontWeight: 600, fontSize: '0.85rem', color: '#333', marginBottom: '0.3rem', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Contact</div>
          {partner.contactName && (
            <div style={{ fontSize: '0.95rem', marginBottom: '0.4rem', color: '#111' }}>
              {partner.contactName}
              {partner.contactTitle && <span style={{ color: '#666', fontSize: '0.88rem' }}> — {partner.contactTitle}</span>}
            </div>
          )}

          {/* Employment verification */}
          {partner.contactName && (() => {
            const empStatus = verifyResult?.status || partner.employmentStatus;
            const empNote   = verifyResult?.note   || partner.employmentNote;
            const checkedAt = partner.employmentCheckedAt;
            const statusStyle: Record<string, { color: string; bg: string; icon: string }> = {
              CONFIRMED: { color: '#000', bg: '#f0f0f0', icon: '✅' },
              MOVED:     { color: '#c00', bg: '#fff0f0', icon: '🚨' },
              NOT_FOUND: { color: '#888', bg: '#f5f5f5', icon: '❓' },
              ERROR:     { color: '#555', bg: '#f5f5f5', icon: '⚠️' },
            };
            const ss = empStatus ? statusStyle[empStatus] : null;
            return (
              <div style={{ marginBottom: '0.6rem' }}>
                <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap', alignItems: 'center' }}>
                  <button
                    onClick={verifyEmployment}
                    disabled={verifying}
                    style={{
                      fontSize: '0.75rem', padding: '3px 10px', cursor: verifying ? 'not-allowed' : 'pointer',
                      background: verifying ? '#ccc' : '#000', color: '#fff',
                      border: 'none', borderRadius: '4px', fontWeight: 600,
                    }}
                  >
                    {verifying ? '🔄 Checking LinkedIn…' : empStatus ? '🔄 Re-verify' : '🔍 Verify Still Employed'}
                  </button>
                  <a
                    href={`https://www.linkedin.com/search/results/people/?keywords=${encodeURIComponent(partner.contactName + ' ' + partner.name)}`}
                    target="_blank" rel="noopener noreferrer"
                    style={{ fontSize: '0.72rem', color: '#555', textDecoration: 'underline' }}
                  >
                    Manual search ↗
                  </a>
                </div>
                {verifyResult?.error && (
                  <div style={{ marginTop: '0.35rem', fontSize: '0.78rem', color: '#c00' }}>
                    ⚠️ {verifyResult.error}
                  </div>
                )}
                {ss && empNote && (
                  <div style={{
                    marginTop: '0.35rem', padding: '0.35rem 0.6rem',
                    background: ss.bg, borderRadius: '5px',
                    fontSize: '0.78rem', color: ss.color,
                    display: 'flex', alignItems: 'center', gap: '0.3rem',
                  }}>
                    {ss.icon} {empNote}
                    {checkedAt && !verifyResult && (
                      <span style={{ color: '#aaa', marginLeft: '0.4rem' }}>
                        · checked {new Date(checkedAt).toLocaleDateString()}
                      </span>
                    )}
                  </div>
                )}
              </div>
            );
          })()}

          {partner.contactEmail && (
            <div style={{ marginTop: '0.25rem', display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
              <a href={`mailto:${partner.contactEmail}`} style={{ fontSize: '0.9rem', color: '#000', textDecoration: 'underline' }}>
                {partner.contactEmail}
              </a>
              <button
                onClick={checkEmail}
                disabled={emailStatus === 'CHECKING'}
                style={{ fontSize: '0.75rem', padding: '2px 8px', cursor: 'pointer', border: '1px solid #bbb', borderRadius: '4px', background: '#fff', color: '#444' }}
              >
                Check
              </button>
              <span style={{ fontSize: '0.8rem', color: emailBadge[emailStatus].color }}>
                {emailBadge[emailStatus].label}
              </span>
            </div>
          )}
          {emailStatusReason && emailStatus === 'INVALID' && (
            <div style={{ fontSize: '0.78rem', color: '#c00', marginTop: '4px' }}>{emailStatusReason}</div>
          )}
        </div>
      )}

      {/* ── PIPELINE STAGE BANNER ── */}
      {(() => {
        const stage = computePipelineStage(partner);
        const sm = STAGE_META[stage];
        const days = daysSinceLastSent(partner);
        const followUpCount = partner.drafts.filter(d => d.category === 'FOLLOW_UP' && d.status === 'SENT').length;
        return (
          <div style={{
            marginTop: '1.25rem',
            padding: '0.75rem 1rem',
            background: sm.bg,
            border: `1px solid ${sm.border}`,
            borderRadius: '8px',
            display: 'flex',
            alignItems: 'flex-start',
            justifyContent: 'space-between',
            gap: '1rem',
            flexWrap: 'wrap',
          }}>
            <div>
              <span style={{ fontWeight: 700, fontSize: '0.9rem', color: sm.color }}>
                {sm.icon} {sm.label}
              </span>
              {stage === 'FOLLOW_UP_DUE' && (
                <span style={{ marginLeft: '0.5rem', fontSize: '0.82rem', color: '#555' }}>
                  — {days} days since last contact{followUpCount > 0 ? ` · ${followUpCount} follow-up${followUpCount > 1 ? 's' : ''} already sent` : ''}
                </span>
              )}
              {stage === 'AWAITING' && (
                <span style={{ marginLeft: '0.5rem', fontSize: '0.82rem', color: '#666' }}>
                  — sent {days}d ago, waiting for reply
                </span>
              )}
              {stage === 'RESPONDED' && (
                <span style={{ marginLeft: '0.5rem', fontSize: '0.82rem', color: '#444' }}>
                  — reply received · generate a response email below
                </span>
              )}
            </div>
            {/* Stage-specific quick actions */}
            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
              {stage === 'FOLLOW_UP_DUE' && !activeDraft && (
                <button
                  onClick={generateNudge}
                  disabled={followUpGenerating}
                  style={{
                    padding: '0.35rem 0.9rem',
                    background: followUpGenerating ? '#ccc' : '#000',
                    color: '#fff', border: 'none', borderRadius: '5px',
                    fontSize: '0.82rem', fontWeight: 600,
                    cursor: followUpGenerating ? 'not-allowed' : 'pointer',
                  }}
                >
                  {followUpGenerating ? '⏳ Generating…' : '↩ Generate Nudge Email'}
                </button>
              )}
              {stage === 'RESPONDED' && !activeDraft && (
                <>
                  {!logResponseOpen && (
                    <button
                      onClick={() => setLogResponseOpen(true)}
                      style={{
                        padding: '0.35rem 0.9rem',
                        background: '#fff', color: '#333',
                        border: '1px solid #ccc', borderRadius: '5px',
                        fontSize: '0.82rem', cursor: 'pointer',
                      }}
                    >
                      📝 Add Response Note
                    </button>
                  )}
                  <button
                    onClick={generateAdvance}
                    disabled={followUpGenerating}
                    style={{
                      padding: '0.35rem 0.9rem',
                      background: followUpGenerating ? '#ccc' : '#000',
                      color: '#fff', border: 'none', borderRadius: '5px',
                      fontSize: '0.82rem', fontWeight: 600,
                      cursor: followUpGenerating ? 'not-allowed' : 'pointer',
                    }}
                  >
                    {followUpGenerating ? '⏳ Generating…' : '💬 Generate Reply Email'}
                  </button>
                </>
              )}
              {stage === 'AWAITING' && (
                <button
                  onClick={() => setLogResponseOpen(true)}
                  style={{
                    padding: '0.35rem 0.9rem',
                    background: '#fff', color: '#333',
                    border: '1px solid #ccc', borderRadius: '5px',
                    fontSize: '0.82rem', cursor: 'pointer',
                  }}
                >
                  📥 Log a Response
                </button>
              )}
            </div>
          </div>
        );
      })()}

      {/* Log response inline form */}
      {logResponseOpen && (
        <div style={{ marginTop: '0.75rem', padding: '0.875rem 1rem', background: '#fff', border: '1px solid #e5e5e5', borderRadius: '7px' }}>
          <div style={{ fontWeight: 600, fontSize: '0.85rem', marginBottom: '0.4rem', color: '#000' }}>
            📥 Log their response
          </div>
          <textarea
            value={logResponseNote}
            onChange={e => setLogResponseNote(e.target.value)}
            placeholder="Brief note about what they said — e.g. 'Interested, asked for deck' or 'Out of office, follow up in March'"
            rows={2}
            style={{ width: '100%', padding: '0.45rem 0.6rem', border: '1px solid #ccc', borderRadius: '5px', fontSize: '0.85rem', lineHeight: '1.5', boxSizing: 'border-box', fontFamily: 'inherit', resize: 'vertical' }}
          />
          <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.5rem' }}>
            <button
              onClick={logResponse}
              disabled={loggingResponse}
              style={{ padding: '0.35rem 0.9rem', background: loggingResponse ? '#ccc' : '#000', color: '#fff', border: 'none', borderRadius: '5px', fontSize: '0.82rem', fontWeight: 600, cursor: loggingResponse ? 'not-allowed' : 'pointer' }}
            >
              {loggingResponse ? 'Saving…' : '✓ Save Response'}
            </button>
            <button
              onClick={() => { setLogResponseOpen(false); setLogResponseNote(''); }}
              style={{ padding: '0.35rem 0.9rem', background: '#fff', color: '#555', border: '1px solid #ddd', borderRadius: '5px', fontSize: '0.82rem', cursor: 'pointer' }}
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* ── OUTREACH SECTION ── */}
      <div style={{ marginTop: '2rem', borderTop: '2px solid #e5e5e5', paddingTop: '1.5rem' }}>
        <h2 style={{ marginBottom: '1rem', fontSize: '1.1rem', color: '#000' }}>📧 Outreach Email</h2>

        {sentMessage && (
          <div style={{ padding: '0.75rem 1rem', background: '#f0f0f0', border: '1px solid #ccc', borderRadius: '6px', marginBottom: '1rem', color: '#000', fontSize: '0.9rem' }}>
            {sentMessage}
          </div>
        )}

        {error && (
          <div style={{ padding: '0.75rem 1rem', background: '#fff0f0', border: '1px solid #f0aaaa', borderRadius: '6px', marginBottom: '1rem', color: '#c00', fontSize: '0.9rem' }}>
            ⚠️ {error}
          </div>
        )}

        {/* ── Already-sent guard ── */}
        {alreadySent && !activeDraft && !sentMessage && (
          <div style={{
            padding: '0.875rem 1.1rem',
            background: '#f7f7f7',
            border: '1px solid #e0e0e0',
            borderLeft: '4px solid #111',
            borderRadius: '8px',
            marginBottom: '1rem',
          }}>
            <div style={{ fontWeight: 700, fontSize: '0.88rem', color: '#111', marginBottom: '0.2rem' }}>
              📧 Outreach already sent{alreadySentDate ? ` · ${new Date(alreadySentDate).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}` : ''}
            </div>
            <div style={{ fontSize: '0.82rem', color: '#666', lineHeight: 1.5 }}>
              Initial outreach is locked to prevent duplicate emails. Use the follow-up tools above to send a nudge or respond to a reply.
            </div>
          </div>
        )}

        {/* ── Generate button — hidden once outreach has been sent ── */}
        {!activeDraft && !alreadySent && (
          <>
            <button
              onClick={generateEmail}
              disabled={generating || !partner.contactEmail}
              style={{
                padding: '0.6rem 1.4rem',
                background: generating ? '#ccc' : '#000',
                color: '#fff',
                border: 'none',
                borderRadius: '6px',
                fontSize: '0.95rem',
                cursor: generating || !partner.contactEmail ? 'not-allowed' : 'pointer',
                fontWeight: 600,
              }}
            >
              {generating ? '⏳ Researching & Generating…' : '✨ Generate Outreach Email'}
            </button>
            {!partner.contactEmail && (
              <p style={{ color: '#888', fontSize: '0.85rem', marginTop: '0.5rem' }}>
                ⚠️ No contact email on record — cannot send outreach.
              </p>
            )}
          </>
        )}

        {/* Draft Preview & Edit */}
        {activeDraft && (
          <div style={{ marginTop: '1.25rem', border: '1px solid #e5e5e5', borderRadius: '8px', background: '#fff', padding: '1.25rem' }}>
            <div style={{ fontWeight: 600, marginBottom: '0.75rem', color: '#000', fontSize: '0.95rem' }}>
              📝 Review &amp; Edit Draft
              {activeDraft?.draftType === 'nudge'   && <span style={{ marginLeft: '0.5rem', fontSize: '0.78rem', background: '#f0f0f0', color: '#555', padding: '2px 7px', borderRadius: '10px', fontWeight: 400 }}>↩ Nudge (no reply)</span>}
              {activeDraft?.draftType === 'advance'  && <span style={{ marginLeft: '0.5rem', fontSize: '0.78rem', background: '#f0f0f0', color: '#555', padding: '2px 7px', borderRadius: '10px', fontWeight: 400 }}>💬 Reply (advance)</span>}
              <span style={{ fontWeight: 400, fontSize: '0.82rem', color: '#777', marginLeft: '0.5rem' }}>
                — approve before sending
              </span>
            </div>

            <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, marginBottom: '0.25rem', color: '#444' }}>Subject</label>
            <input
              value={editedSubject}
              onChange={e => setEditedSubject(e.target.value)}
              style={{ width: '100%', padding: '0.5rem', border: '1px solid #ccc', borderRadius: '4px', fontSize: '0.92rem', marginBottom: '0.875rem', boxSizing: 'border-box', color: '#111' }}
            />

            <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, marginBottom: '0.25rem', color: '#444' }}>Email Body</label>
            <textarea
              value={editedBody}
              onChange={e => setEditedBody(e.target.value)}
              rows={15}
              style={{ width: '100%', padding: '0.6rem', border: '1px solid #ccc', borderRadius: '4px', fontSize: '0.88rem', lineHeight: '1.6', resize: 'vertical', boxSizing: 'border-box', fontFamily: 'inherit', color: '#111' }}
            />

            <div style={{ marginTop: '0.75rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <input type="checkbox" id="deck" checked={includeDeck} onChange={e => setIncludeDeck(e.target.checked)} />
              <label htmlFor="deck" style={{ fontSize: '0.88rem', cursor: 'pointer', color: '#444' }}>
                📎 Attach COARE Holdings deck (PDF)
              </label>
            </div>

            {emailStatus !== 'VALID' && (
              <div style={{ marginTop: '0.75rem', padding: '0.5rem 0.75rem', background: '#f5f5f5', border: '1px solid #ccc', borderRadius: '4px', fontSize: '0.83rem', color: '#555' }}>
                ⚠️ Click "Check" above to validate the email address before sending.
              </div>
            )}

            <div style={{ display: 'flex', gap: '0.75rem', marginTop: '1rem' }}>
              <button
                onClick={sendEmail}
                disabled={!canSend}
                style={{
                  padding: '0.6rem 1.4rem',
                  background: canSend ? '#000' : '#ccc',
                  color: '#fff',
                  border: 'none',
                  borderRadius: '6px',
                  fontSize: '0.95rem',
                  cursor: canSend ? 'pointer' : 'not-allowed',
                  fontWeight: 600,
                }}
              >
                {sending ? '📤 Sending…' : '✅ Approve & Send'}
              </button>
              <button
                onClick={discardDraft}
                disabled={sending}
                style={{ padding: '0.6rem 1.2rem', background: '#fff', border: '1px solid #ccc', borderRadius: '6px', fontSize: '0.92rem', cursor: 'pointer', color: '#555' }}
              >
                🗑️ Discard
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Message History */}
      <h2 style={{ marginTop: '2rem', fontSize: '1.05rem', color: '#000' }}>Message History</h2>
      {partner.messages.length === 0 ? (
        <p style={{ color: '#999', fontSize: '0.88rem' }}>No messages yet.</p>
      ) : (
        partner.messages.map(m => (
          <div key={m.id} style={{ marginBottom: '0.4rem', padding: '0.55rem 0.75rem', background: '#f9f9f9', border: '1px solid #e5e5e5', borderRadius: '4px' }}>
            <span style={{ fontWeight: 600, fontSize: '0.78rem', color: '#444' }}>[{m.direction}]</span>{' '}
            <span style={{ fontSize: '0.88rem', color: '#222' }}>{m.body.slice(0, 150)}{m.body.length > 150 ? '…' : ''}</span>
            <span style={{ float: 'right', color: '#bbb', fontSize: '0.75rem' }}>{new Date(m.createdAt).toLocaleString()}</span>
          </div>
        ))
      )}

      {/* All Drafts */}
      <h2 style={{ marginTop: '2rem', fontSize: '1.05rem', color: '#000' }}>Draft History</h2>
      {partner.drafts.length === 0 ? (
        <p style={{ color: '#999', fontSize: '0.88rem' }}>No drafts.</p>
      ) : (
        partner.drafts.map(d => (
          <div key={d.id} style={{ marginBottom: '0.4rem', padding: '0.55rem 0.75rem', background: '#fff', border: '1px solid #e5e5e5', borderRadius: '4px', fontSize: '0.88rem' }}>
            <span style={{ fontWeight: 600, fontSize: '0.78rem', background: '#f0f0f0', color: '#555', padding: '1px 6px', borderRadius: '3px' }}>{d.category}</span>
            {d.subject && <span style={{ marginLeft: '0.5rem', color: '#333' }}>{d.subject}</span>}
            <span style={{ marginLeft: '0.75rem', color: d.status === 'SENT' ? '#000' : d.status === 'PENDING' ? '#555' : '#999', fontSize: '0.8rem', fontWeight: d.status === 'SENT' ? 600 : 400 }}>
              {d.status}{d.sentAt ? ` · ${new Date(d.sentAt).toLocaleDateString()}` : ''}
            </span>
          </div>
        ))
      )}

      {/* ── NEWS SECTION ── */}
      <div style={{ marginTop: '2.5rem', borderTop: '2px solid #e5e5e5', paddingTop: '1.5rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.75rem' }}>
          <h2 style={{ margin: 0, fontSize: '1.05rem', color: '#000' }}>📰 Latest News</h2>
          <button
            onClick={loadNews}
            disabled={newsLoading}
            style={{
              padding: '0.35rem 0.9rem',
              border: '1px solid #ddd',
              borderRadius: '5px',
              background: '#fff',
              fontSize: '0.82rem',
              cursor: newsLoading ? 'not-allowed' : 'pointer',
              color: '#444',
            }}
          >
            {newsLoading ? '⏳ Loading…' : newsLoaded ? '↻ Refresh' : '🔍 Load News'}
          </button>
        </div>

        {!newsLoaded && !newsLoading && (
          <p style={{ color: '#aaa', fontSize: '0.85rem' }}>
            Click "Load News" to pull recent articles about {partner.name} — useful for pre-call research.
          </p>
        )}

        {newsError && (
          <p style={{ color: '#c00', fontSize: '0.85rem' }}>⚠️ {newsError}</p>
        )}

        {newsLoaded && newsItems.length === 0 && !newsLoading && (
          <p style={{ color: '#888', fontSize: '0.85rem' }}>No recent news found for {partner.name}.</p>
        )}

        {newsItems.length > 0 && (
          <div style={{ border: '1px solid #e5e5e5', borderRadius: '8px', overflow: 'hidden', background: '#fff' }}>
            {newsItems.map((item, i) => (
              <a
                key={i}
                href={item.link}
                target="_blank"
                rel="noopener noreferrer"
                style={{
                  display: 'block',
                  padding: '0.85rem 1rem',
                  borderBottom: i < newsItems.length - 1 ? '1px solid #f0f0f0' : 'none',
                  textDecoration: 'none',
                  color: 'inherit',
                }}
                onMouseEnter={e => (e.currentTarget.style.background = '#f9f9f9')}
                onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}
              >
                <div style={{ fontSize: '0.88rem', fontWeight: 600, color: '#111', lineHeight: '1.4', marginBottom: '0.2rem' }}>
                  {item.title}
                </div>
                {item.snippet && (
                  <div style={{ fontSize: '0.78rem', color: '#555', lineHeight: '1.45', marginBottom: '0.3rem' }}>
                    {item.snippet}
                  </div>
                )}
                <div style={{ fontSize: '0.72rem', color: '#aaa', display: 'flex', gap: '0.6rem' }}>
                  <span>{item.source}</span>
                  <span>·</span>
                  <span>{timeAgo(item.pubDate)}</span>
                </div>
              </a>
            ))}
          </div>
        )}
      </div>
    </main>
  );
}
