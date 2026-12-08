'use client';

import { useEffect, useState } from 'react';

type Draft = {
  id: string;
  subject: string | null;
  body: string;
  category: string;
  region: string;
  sequence: number;
  status: string;
  recipientName: string | null;
  recipientEmail: string | null;
  createdAt: string;
  sentAt: string | null;
  programId: string | null;
  Partner?: { name: string; status: string };
  Program?: { name: string } | null;
};

type UpcomingNudge = {
  id: string;
  name: string;
  followUpDue: string;
  firstSentAt: string | null;
  Program?: { name: string } | null;
};

type Tab = 'PENDING' | 'SENT' | 'UPCOMING';

function daysUntil(date: string) {
  const diff = new Date(date).getTime() - Date.now();
  return Math.ceil(diff / 86400000);
}

function fmt(iso: string) {
  return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

export default function DraftsPage() {
  const [tab, setTab]       = useState<Tab>('PENDING');
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [upcoming, setUpcoming] = useState<UpcomingNudge[]>([]);
  const [programs, setPrograms] = useState<{ id: string; name: string }[]>([]);
  const [programId, setProgramId] = useState<string>('');
  const [loading, setLoading]     = useState(true);
  const [pending, setPending]     = useState<Record<string, boolean>>({});
  const [error, setError]         = useState<Record<string, string>>({});
  const [expanded, setExpanded]   = useState<Record<string, boolean>>({});
  const [partnerStatus, setPartnerStatus] = useState<Record<string, string>>({});
  const [selected, setSelected]   = useState<Set<string>>(new Set());
  const [batchSending, setBatchSending] = useState(false);
  const [batchResult, setBatchResult]   = useState('');

  useEffect(() => {
    fetch('/api/programs').then(r => r.json()).then(data => {
      if (Array.isArray(data)) setPrograms(data);
    });
  }, []);

  useEffect(() => { setSelected(new Set()); setBatchResult(''); }, [tab, programId]);

  useEffect(() => {
    setLoading(true);
    if (tab === 'UPCOMING') {
      const url = `/api/drafts/upcoming?days=30${programId ? `&programId=${programId}` : ''}`;
      fetch(url).then(r => r.json()).then(data => { setUpcoming(data); setLoading(false); });
    } else {
      const url = `/api/drafts?status=${tab}${programId ? `&programId=${programId}` : ''}`;
      fetch(url).then(r => r.json()).then(data => { setDrafts(data); setLoading(false); });
    }
  }, [tab, programId]);

  function toggleSelect(id: string) {
    setSelected(prev => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  }

  function toggleAll() {
    const pendingIds = drafts.map(d => d.id);
    setSelected(prev => prev.size === pendingIds.length ? new Set() : new Set(pendingIds));
  }

  async function batchApprove() {
    const ids = Array.from(selected);
    if (!ids.length) return;
    setBatchSending(true); setBatchResult('');
    let sent = 0, failed = 0;
    for (const id of ids) {
      setPending(p => ({ ...p, [id]: true }));
      const res = await fetch(`/api/drafts/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'APPROVE' }),
      });
      if (res.ok) {
        sent++;
        setDrafts(prev => prev.filter(d => d.id !== id));
        setSelected(prev => { const n = new Set(prev); n.delete(id); return n; });
      } else {
        failed++;
        const body = await res.json().catch(() => ({}));
        setError(e => ({ ...e, [id]: body.error ?? 'Send failed' }));
      }
      setPending(p => ({ ...p, [id]: false }));
    }
    setBatchResult(`✅ ${sent} sent${failed ? ` · ⚠ ${failed} failed` : ''}`);
    setBatchSending(false);
  }

  async function review(id: string, action: 'APPROVE' | 'REJECT') {
    setPending(p => ({ ...p, [id]: true }));
    setError(e => ({ ...e, [id]: '' }));
    const res = await fetch(`/api/drafts/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action }),
    });
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      setPending(p => ({ ...p, [id]: false }));
      setError(e => ({ ...e, [id]: body.error ?? 'Something went wrong' }));
      return;
    }
    setDrafts(prev => prev.filter(d => d.id !== id));
    setPending(p => ({ ...p, [id]: false }));
  }

  async function markStatus(draftId: string, action: 'MARK_REPLIED' | 'MARK_NOT_INTERESTED' | 'MARK_DNC') {
    setPending(p => ({ ...p, [draftId]: true }));
    const res = await fetch(`/api/drafts/${draftId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action }),
    });
    const data = await res.json().catch(() => ({}));
    setPending(p => ({ ...p, [draftId]: false }));
    if (res.ok) {
      setPartnerStatus(s => ({ ...s, [draftId]: data.partnerStatus }));
    }
  }

  const seqLabel = (seq: number) => seq >= 2 ? '4-wk follow-up' : 'First outreach';
  const seqStyle = (seq: number): React.CSSProperties =>
    seq >= 2
      ? { background: '#fff8e1', color: '#b45309', border: '1px solid #fcd34d' }
      : { background: '#f0f0f0', color: '#555', border: '1px solid #e0e0e0' };

  const tabStyle = (active: boolean): React.CSSProperties => ({
    padding: '0.4rem 1.1rem', borderRadius: '6px', border: 'none',
    fontWeight: 600, fontSize: '0.85rem', cursor: 'pointer',
    background: active ? '#000' : 'transparent', color: active ? '#fff' : '#888',
  });

  const STATUS_LABELS: Record<string, { label: string; color: string }> = {
    REPLIED:       { label: '💬 Replied',        color: '#16a34a' },
    INTERESTED:    { label: '⭐ Interested',      color: '#2563eb' },
    NOT_INTERESTED:{ label: '👎 Not Interested',  color: '#9ca3af' },
    DNC:           { label: '🚫 Do Not Contact',  color: '#dc2626' },
    COMPLETED:     { label: '✅ Sequence Done',   color: '#6b7280' },
  };

  return (
    <main style={{ fontFamily: 'system-ui, sans-serif', minHeight: '100vh', background: '#f5f5f5', padding: '2rem' }}>
      <div style={{ maxWidth: '820px', margin: '0 auto' }}>

        {/* Header */}
        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: '1.25rem', flexWrap: 'wrap', gap: '0.75rem' }}>
          <h1 style={{ fontSize: '1.4rem', color: '#000', margin: 0, fontWeight: 700 }}>Outreach Letters</h1>
          <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
            {programs.length > 0 && (
              <select value={programId} onChange={e => setProgramId(e.target.value)}
                style={{ padding: '0.4rem 0.7rem', border: '1px solid #ddd', borderRadius: '6px', fontSize: '0.82rem', background: '#fff', color: '#444' }}
              >
                <option value="">All Programs</option>
                {programs.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            )}
          </div>
        </div>

        {/* Tabs */}
        <div style={{ display: 'flex', gap: '0.35rem', background: '#ececec', padding: '4px', borderRadius: '8px', width: 'fit-content', marginBottom: '1.25rem' }}>
          <button style={tabStyle(tab === 'PENDING')}  onClick={() => setTab('PENDING')}>Pending Approval</button>
          <button style={tabStyle(tab === 'SENT')}     onClick={() => setTab('SENT')}>Sent Letters</button>
          <button style={tabStyle(tab === 'UPCOMING')} onClick={() => setTab('UPCOMING')}>Upcoming Nudges</button>
        </div>

        {/* Subtitle */}
        <p style={{ color: '#666', fontSize: '0.85rem', marginBottom: '1.25rem' }}>
          {loading ? 'Loading…' : tab === 'PENDING'
            ? `${drafts.length} draft${drafts.length !== 1 ? 's' : ''} awaiting approval · Approving sends immediately`
            : tab === 'SENT'
            ? `${drafts.length} letter${drafts.length !== 1 ? 's' : ''} sent`
            : `${upcoming.length} follow-up${upcoming.length !== 1 ? 's' : ''} scheduled in the next 30 days`}
        </p>

        {/* ── UPCOMING NUDGES ─────────────────────────────────────────────── */}
        {tab === 'UPCOMING' && !loading && (
          <>
            {upcoming.length === 0 ? (
              <div style={{ background: '#fff', border: '1px solid #e5e5e5', borderRadius: '10px', padding: '2.5rem', textAlign: 'center', color: '#999' }}>
                <div style={{ fontSize: '2rem', marginBottom: '0.5rem' }}>📅</div>
                <div>No follow-ups scheduled in the next 30 days.</div>
              </div>
            ) : (
              <div style={{ background: '#fff', border: '1px solid #e5e5e5', borderRadius: '12px', overflow: 'hidden' }}>
                {upcoming.map((p, i) => {
                  const d = daysUntil(p.followUpDue);
                  const overdue = d < 0;
                  const soon    = d <= 3;
                  return (
                    <div key={p.id} style={{ display: 'flex', alignItems: 'center', gap: '1rem', padding: '0.85rem 1.2rem', borderBottom: i < upcoming.length - 1 ? '1px solid #f0f0f0' : 'none' }}>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontWeight: 600, fontSize: '0.93rem', color: '#000' }}>{p.name}</div>
                        {p.Program && <div style={{ fontSize: '0.74rem', color: '#aaa', marginTop: '0.1rem' }}>{p.Program.name}</div>}
                        {p.firstSentAt && <div style={{ fontSize: '0.74rem', color: '#999', marginTop: '0.1rem' }}>First sent: {fmt(p.firstSentAt)}</div>}
                      </div>
                      <div style={{ textAlign: 'right', flexShrink: 0 }}>
                        <div style={{
                          fontSize: '0.82rem', fontWeight: 700,
                          color: overdue ? '#dc2626' : soon ? '#d97706' : '#16a34a',
                        }}>
                          {overdue ? `${Math.abs(d)}d overdue` : d === 0 ? 'Due today' : `In ${d} day${d !== 1 ? 's' : ''}`}
                        </div>
                        <div style={{ fontSize: '0.74rem', color: '#aaa', marginTop: '0.1rem' }}>{fmt(p.followUpDue)}</div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}

        {/* ── BATCH CONTROLS ──────────────────────────────────────────────── */}
        {tab === 'PENDING' && !loading && drafts.length > 0 && (
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '1rem', padding: '0.7rem 1rem', background: '#fff', border: '1px solid #e5e5e5', borderRadius: '8px', flexWrap: 'wrap' }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer', fontSize: '0.85rem', color: '#555', userSelect: 'none' }}>
              <input
                type="checkbox"
                checked={selected.size === drafts.length && drafts.length > 0}
                onChange={toggleAll}
                style={{ width: 16, height: 16, cursor: 'pointer' }}
              />
              {selected.size === drafts.length ? 'Deselect all' : `Select all (${drafts.length})`}
            </label>
            {selected.size > 0 && (
              <>
                <span style={{ color: '#ddd' }}>|</span>
                <span style={{ fontSize: '0.82rem', color: '#888' }}>{selected.size} selected</span>
                <button
                  onClick={batchApprove}
                  disabled={batchSending}
                  style={{ padding: '0.4rem 1.1rem', background: '#000', color: '#fff', border: 'none', borderRadius: '6px', fontSize: '0.85rem', fontWeight: 600, cursor: batchSending ? 'wait' : 'pointer', opacity: batchSending ? 0.6 : 1 }}
                >
                  {batchSending ? '⏳ Sending…' : `✅ Approve & Send ${selected.size}`}
                </button>
              </>
            )}
            {batchResult && <span style={{ fontSize: '0.82rem', color: batchResult.startsWith('✅') ? '#16a34a' : '#c00' }}>{batchResult}</span>}
          </div>
        )}

        {/* ── PENDING / SENT CARDS ─────────────────────────────────────────── */}
        {tab !== 'UPCOMING' && (
          <>
            {!loading && drafts.length === 0 && (
              <div style={{ background: '#fff', border: '1px solid #e5e5e5', borderRadius: '10px', padding: '2.5rem', textAlign: 'center', color: '#999' }}>
                <div style={{ fontSize: '2rem', marginBottom: '0.5rem' }}>{tab === 'PENDING' ? '✅' : '📭'}</div>
                <div>{tab === 'PENDING' ? 'Queue is clear. New drafts arrive each weekday morning.' : 'No letters sent yet.'}</div>
              </div>
            )}

            {drafts.map(d => {
              const isExpanded   = expanded[d.id] ?? false;
              const pStatus      = partnerStatus[d.id] ?? d.Partner?.status;
              const statusInfo   = pStatus ? STATUS_LABELS[pStatus] : null;

              return (
                <div key={d.id} style={{ background: '#fff', border: `1px solid ${tab === 'PENDING' && selected.has(d.id) ? '#000' : '#e5e5e5'}`, borderRadius: '12px', padding: '1.4rem', marginBottom: '1rem', boxShadow: '0 1px 3px rgba(0,0,0,0.04)' }}>

                  {/* Header */}
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '0.6rem' }}>
                    <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.75rem' }}>
                      {tab === 'PENDING' && (
                        <input
                          type="checkbox"
                          checked={selected.has(d.id)}
                          onChange={() => toggleSelect(d.id)}
                          style={{ width: 16, height: 16, marginTop: 3, cursor: 'pointer', flexShrink: 0 }}
                        />
                      )}
                      <div>
                      <div style={{ fontWeight: 700, fontSize: '1rem', color: '#000' }}>
                        {d.Partner?.name ?? 'Unknown Company'}
                      </div>
                      <div style={{ fontSize: '0.78rem', color: '#888', marginTop: '0.2rem', display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
                        <span>{d.region}</span>
                        {d.Program && <span style={{ background: '#f0f0f0', color: '#555', padding: '1px 7px', borderRadius: '8px', fontSize: '0.7rem', fontWeight: 600 }}>{d.Program.name}</span>}
                        <span>·</span>
                        <span>{tab === 'SENT' && d.sentAt ? `Sent ${fmt(d.sentAt)}` : `Drafted ${fmt(d.createdAt)}`}</span>
                      </div>
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: '0.4rem', alignItems: 'center', flexShrink: 0 }}>
                      {statusInfo && (
                        <span style={{ fontSize: '0.72rem', fontWeight: 600, color: statusInfo.color, padding: '3px 8px', borderRadius: '5px', background: '#f9f9f9', border: '1px solid #e5e5e5' }}>
                          {statusInfo.label}
                        </span>
                      )}
                      <span style={{ fontSize: '0.72rem', fontWeight: 600, padding: '3px 9px', borderRadius: '5px', whiteSpace: 'nowrap', ...seqStyle(d.sequence) }}>
                        {seqLabel(d.sequence)}
                      </span>
                    </div>
                  </div>

                  {/* To / Subject */}
                  <div style={{ background: '#f7f7f7', borderRadius: '7px', padding: '0.55rem 0.85rem', marginBottom: '0.85rem', fontSize: '0.82rem', color: '#444', lineHeight: '1.7' }}>
                    <div>
                      <span style={{ color: '#999', fontWeight: 600, display: 'inline-block', width: '4.5rem' }}>To:</span>
                      {d.recipientName ? `${d.recipientName} <${d.recipientEmail}>` : (d.recipientEmail ?? '—')}
                    </div>
                    <div>
                      <span style={{ color: '#999', fontWeight: 600, display: 'inline-block', width: '4.5rem' }}>Subject:</span>
                      {d.subject ?? '—'}
                    </div>
                  </div>

                  {/* Body */}
                  <div style={{
                    background: '#fafafa', border: '1px solid #ebebeb', borderRadius: '6px',
                    padding: '0.9rem 1rem', fontSize: '0.85rem', color: '#333', lineHeight: '1.65',
                    whiteSpace: 'pre-wrap', marginBottom: tab === 'PENDING' ? '1rem' : '0.5rem',
                    maxHeight: isExpanded || tab === 'PENDING' ? '500px' : '100px',
                    overflowY: isExpanded || tab === 'PENDING' ? 'auto' : 'hidden',
                    transition: 'max-height 0.2s ease', position: 'relative',
                  }}>
                    {d.body}
                    {tab === 'SENT' && !isExpanded && (
                      <div style={{ position: 'absolute', bottom: 0, left: 0, right: 0, height: '40px', background: 'linear-gradient(transparent, #fafafa)' }} />
                    )}
                  </div>

                  {/* Expand toggle for sent */}
                  {tab === 'SENT' && (
                    <button onClick={() => setExpanded(e => ({ ...e, [d.id]: !isExpanded }))}
                      style={{ background: 'none', border: 'none', color: '#888', fontSize: '0.8rem', cursor: 'pointer', padding: '0 0 0.6rem', textDecoration: 'underline' }}
                    >
                      {isExpanded ? 'Show less' : 'Read full letter'}
                    </button>
                  )}

                  {/* Error */}
                  {error[d.id] && <div style={{ color: '#c00', fontSize: '0.8rem', marginBottom: '0.6rem' }}>⚠ {error[d.id]}</div>}

                  {/* Pending actions */}
                  {tab === 'PENDING' && (
                    <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'center' }}>
                      <button onClick={() => review(d.id, 'APPROVE')} disabled={!!pending[d.id]}
                        style={{ padding: '0.5rem 1.2rem', background: '#000', color: '#fff', border: 'none', borderRadius: '6px', fontSize: '0.85rem', fontWeight: 600, cursor: pending[d.id] ? 'wait' : 'pointer', opacity: pending[d.id] ? 0.6 : 1 }}
                      >
                        {pending[d.id] ? 'Sending…' : '✅ Approve & Send'}
                      </button>
                      <button onClick={() => review(d.id, 'REJECT')} disabled={!!pending[d.id]}
                        style={{ padding: '0.5rem 1.1rem', background: '#fff', color: '#c00', border: '1px solid #e0e0e0', borderRadius: '6px', fontSize: '0.85rem', fontWeight: 600, cursor: pending[d.id] ? 'wait' : 'pointer' }}
                      >
                        ❌ Reject
                      </button>
                    </div>
                  )}

                  {/* Sent letter response tracking */}
                  {tab === 'SENT' && !statusInfo && (
                    <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', marginTop: '0.5rem' }}>
                      <span style={{ fontSize: '0.75rem', color: '#aaa', alignSelf: 'center' }}>Response:</span>
                      {[
                        { action: 'MARK_REPLIED'        as const, label: '💬 Replied',         col: '#16a34a' },
                        { action: 'MARK_NOT_INTERESTED' as const, label: '👎 Not Interested',  col: '#9ca3af' },
                        { action: 'MARK_DNC'            as const, label: '🚫 Do Not Contact',  col: '#dc2626' },
                      ].map(btn => (
                        <button key={btn.action} onClick={() => markStatus(d.id, btn.action)} disabled={!!pending[d.id]}
                          style={{ padding: '0.3rem 0.8rem', border: `1px solid #e5e5e5`, borderRadius: '5px', background: '#fff', fontSize: '0.75rem', color: btn.col, fontWeight: 600, cursor: 'pointer', opacity: pending[d.id] ? 0.5 : 1 }}
                        >
                          {btn.label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </>
        )}
      </div>
    </main>
  );
}
