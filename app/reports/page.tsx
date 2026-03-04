'use client';

import { useEffect, useState } from 'react';

interface CycleRow {
  id: string;
  name: string;
  partnerType: string;
  region: string;
  interest: string;
  contactName?: string;
  contactTitle?: string;
  firstSentAt: string | null;
  lastSentAt: string | null;
  emailCount: number;
  hasResponse: boolean;
  pipelineStage: string;
  conviction: string;
  employmentFlag: string | null;
  status: string;
}

interface CycleStats {
  totalContacted: number;
  totalResponded: number;
  responseRate: number;
  byType: Record<string, number>;
  byRegion: Record<string, number>;
}

interface SummaryResult {
  headline?: string;
  overview?: string;
  highlights?: string[];
  risks?: string[];
  nextSteps?: string;
}

const CONVICTION_META: Record<string, { label: string; color: string; bg: string }> = {
  high:       { label: 'High',       color: '#000', bg: '#e6f4ea' },
  medium:     { label: 'Medium',     color: '#333', bg: '#f5f5f5' },
  developing: { label: 'Developing', color: '#555', bg: '#fff8e6' },
  pending:    { label: 'Pending',    color: '#888', bg: '#fafafa' },
  inactive:   { label: 'Inactive',   color: '#c00', bg: '#fff0f0' },
};

const STAGE_ICON: Record<string, string> = {
  RESPONDED:     '💬',
  FOLLOW_UP_DUE: '⏰',
  AWAITING:      '📤',
  DONE:          '✅',
  OPT_OUT:       '🚫',
  NOT_STARTED:   '🆕',
};

const TYPE_COLORS: Record<string, string> = {
  PHARMA: '#1a1a2e', BIOTECH: '#16213e', INVESTOR: '#0f3460', OTHER: '#888',
};

function fmt(iso: string | null): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

export default function ReportsPage() {
  const [loading, setLoading]     = useState(true);
  const [stats, setStats]         = useState<CycleStats | null>(null);
  const [rows, setRows]           = useState<CycleRow[]>([]);
  const [generatedAt, setGenAt]   = useState('');
  const [filterType, setFilterType] = useState<string>('ALL');
  const [filterRegion, setFilterRegion] = useState<string>('ALL');

  const [summaryLoading, setSummaryLoading] = useState(false);
  const [summary, setSummary]               = useState<SummaryResult | null>(null);
  const [summaryError, setSummaryError]     = useState('');

  useEffect(() => { loadData(); }, []);

  async function loadData() {
    setLoading(true);
    try {
      const res = await fetch('/api/reports/cycle');
      const data = await res.json();
      setStats(data.stats);
      setRows(data.rows);
      setGenAt(data.generatedAt);
    } finally {
      setLoading(false);
    }
  }

  async function generateSummary() {
    if (!stats || !rows.length) return;
    setSummaryLoading(true);
    setSummaryError('');
    try {
      const res = await fetch('/api/reports/summary', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ stats, rows }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed');
      setSummary(data);
    } catch (e: any) {
      setSummaryError(e.message);
    } finally {
      setSummaryLoading(false);
    }
  }

  const filtered = rows.filter(r => {
    if (filterType !== 'ALL'   && r.partnerType !== filterType) return false;
    if (filterRegion !== 'ALL' && r.region !== filterRegion)    return false;
    return true;
  });

  const regions = Array.from(new Set(rows.map(r => r.region))).sort();

  if (loading) return <p style={{ padding: '2rem', fontFamily: 'system-ui, sans-serif' }}>Loading report…</p>;

  return (
    <main style={{ padding: '2rem', maxWidth: '960px', margin: '0 auto', fontFamily: 'system-ui, sans-serif', background: '#f5f5f5', minHeight: '100vh' }}>

      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '1.5rem' }}>
        <div>
          <a href="/partners" style={{ fontSize: '0.85rem', color: '#555', textDecoration: 'none' }}>← Partners</a>
          <h1 style={{ margin: '0.25rem 0 0.25rem', fontSize: '1.6rem', fontWeight: 700, color: '#000' }}>BD Campaign Report</h1>
          <p style={{ margin: 0, fontSize: '0.82rem', color: '#888' }}>
            COARE Holdings · Generated {generatedAt ? new Date(generatedAt).toLocaleString() : '—'}
          </p>
        </div>
        <button
          onClick={() => window.print()}
          style={{
            padding: '6px 16px', fontSize: '0.82rem', background: '#000', color: '#fff',
            border: 'none', borderRadius: '8px', cursor: 'pointer', marginTop: '1rem',
          }}
        >
          🖨 Print / Export PDF
        </button>
      </div>

      {/* Stats tiles */}
      {stats && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '0.75rem', marginBottom: '1.5rem' }}>
          {[
            { label: 'Contacted',       value: stats.totalContacted },
            { label: 'Responded',       value: stats.totalResponded },
            { label: 'Response Rate',   value: `${stats.responseRate}%` },
            { label: 'Pharma / Biotech', value: `${(stats.byType.PHARMA || 0) + (stats.byType.BIOTECH || 0)}` },
          ].map(({ label, value }) => (
            <div key={label} style={{ background: '#fff', border: '1px solid #e5e5e5', borderRadius: '10px', padding: '0.875rem 1rem' }}>
              <div style={{ fontSize: '1.6rem', fontWeight: 700, color: '#000', lineHeight: 1 }}>{value}</div>
              <div style={{ fontSize: '0.76rem', color: '#888', marginTop: '0.25rem', textTransform: 'uppercase', letterSpacing: '0.04em' }}>{label}</div>
            </div>
          ))}
        </div>
      )}

      {/* Breakdown row */}
      {stats && (
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem', marginBottom: '1.5rem' }}>
          <div style={{ background: '#fff', border: '1px solid #e5e5e5', borderRadius: '10px', padding: '0.875rem 1rem' }}>
            <div style={{ fontSize: '0.72rem', fontWeight: 600, color: '#888', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '0.5rem' }}>By Type</div>
            {Object.entries(stats.byType).filter(([, n]) => n > 0).map(([t, n]) => (
              <div key={t} style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.85rem', marginBottom: '0.2rem' }}>
                <span style={{ color: TYPE_COLORS[t] || '#555' }}>{t}</span>
                <span style={{ fontWeight: 600 }}>{n}</span>
              </div>
            ))}
          </div>
          <div style={{ background: '#fff', border: '1px solid #e5e5e5', borderRadius: '10px', padding: '0.875rem 1rem' }}>
            <div style={{ fontSize: '0.72rem', fontWeight: 600, color: '#888', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '0.5rem' }}>By Region</div>
            {Object.entries(stats.byRegion).map(([r, n]) => (
              <div key={r} style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.85rem', marginBottom: '0.2rem' }}>
                <span>{r}</span>
                <span style={{ fontWeight: 600 }}>{n}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* AI Executive Summary */}
      <div style={{ background: '#fff', border: '1px solid #e5e5e5', borderRadius: '10px', padding: '1rem 1.25rem', marginBottom: '1.5rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem' }}>
          <div style={{ fontSize: '0.72rem', fontWeight: 700, color: '#888', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
            Executive Summary (Board)
          </div>
          <button
            onClick={generateSummary}
            disabled={summaryLoading}
            style={{
              padding: '4px 14px', fontSize: '0.78rem', background: summary ? '#eee' : '#000',
              color: summary ? '#555' : '#fff', border: '1px solid #ccc',
              borderRadius: '8px', cursor: summaryLoading ? 'wait' : 'pointer',
            }}
          >
            {summaryLoading ? '⏳ Generating…' : summary ? '↺ Refresh' : '🧠 Generate AI Summary'}
          </button>
        </div>
        {summaryError && <p style={{ color: '#c00', fontSize: '0.85rem' }}>{summaryError}</p>}
        {!summary && !summaryLoading && (
          <p style={{ color: '#aaa', fontSize: '0.85rem', margin: 0 }}>
            Click "Generate AI Summary" to produce a board-ready executive briefing.
          </p>
        )}
        {summary && (
          <div>
            {summary.headline && (
              <p style={{ fontWeight: 700, fontSize: '1rem', color: '#000', margin: '0 0 0.75rem' }}>{summary.headline}</p>
            )}
            {summary.overview && (
              <p style={{ fontSize: '0.88rem', color: '#333', lineHeight: 1.65, margin: '0 0 0.75rem' }}>{summary.overview}</p>
            )}
            {summary.highlights && summary.highlights.length > 0 && (
              <div style={{ marginBottom: '0.75rem' }}>
                <div style={{ fontSize: '0.72rem', fontWeight: 700, color: '#888', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: '0.3rem' }}>Highlights</div>
                <ul style={{ margin: 0, paddingLeft: '1.25rem', fontSize: '0.85rem', color: '#222', lineHeight: 1.65 }}>
                  {summary.highlights.map((h, i) => <li key={i}>{h}</li>)}
                </ul>
              </div>
            )}
            {summary.risks && summary.risks.length > 0 && (
              <div style={{ marginBottom: '0.75rem' }}>
                <div style={{ fontSize: '0.72rem', fontWeight: 700, color: '#888', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: '0.3rem' }}>Risks & Gaps</div>
                <ul style={{ margin: 0, paddingLeft: '1.25rem', fontSize: '0.85rem', color: '#555', lineHeight: 1.65 }}>
                  {summary.risks.map((r, i) => <li key={i}>{r}</li>)}
                </ul>
              </div>
            )}
            {summary.nextSteps && (
              <div>
                <div style={{ fontSize: '0.72rem', fontWeight: 700, color: '#888', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: '0.3rem' }}>Next Steps</div>
                <p style={{ margin: 0, fontSize: '0.85rem', color: '#333', lineHeight: 1.65 }}>{summary.nextSteps}</p>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Filters */}
      <div style={{ display: 'flex', gap: '0.75rem', marginBottom: '0.75rem', flexWrap: 'wrap', alignItems: 'center' }}>
        <span style={{ fontSize: '0.8rem', color: '#666' }}>Filter:</span>
        {['ALL', 'PHARMA', 'BIOTECH', 'INVESTOR', 'OTHER'].map(t => (
          <button
            key={t}
            onClick={() => setFilterType(t)}
            style={{
              padding: '3px 10px', fontSize: '0.78rem', border: `1px solid ${filterType === t ? '#000' : '#ccc'}`,
              borderRadius: '12px', background: filterType === t ? '#000' : '#fff',
              color: filterType === t ? '#fff' : '#666', cursor: 'pointer',
            }}
          >{t}</button>
        ))}
        <span style={{ fontSize: '0.8rem', color: '#666', marginLeft: '0.5rem' }}>Region:</span>
        {['ALL', ...regions].map(r => (
          <button
            key={r}
            onClick={() => setFilterRegion(r)}
            style={{
              padding: '3px 10px', fontSize: '0.78rem', border: `1px solid ${filterRegion === r ? '#000' : '#ccc'}`,
              borderRadius: '12px', background: filterRegion === r ? '#000' : '#fff',
              color: filterRegion === r ? '#fff' : '#666', cursor: 'pointer',
            }}
          >{r}</button>
        ))}
        <span style={{ marginLeft: 'auto', fontSize: '0.8rem', color: '#888' }}>{filtered.length} companies</span>
      </div>

      {/* Outreach log table */}
      <div style={{ background: '#fff', border: '1px solid #e5e5e5', borderRadius: '10px', overflow: 'hidden' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.83rem' }}>
          <thead>
            <tr style={{ background: '#f8f8f8', borderBottom: '1px solid #e5e5e5' }}>
              {['Company', 'Type', 'Region', 'Contact', 'Emails', 'First Contact', 'Conviction', 'Status'].map(h => (
                <th key={h} style={{ padding: '0.65rem 0.75rem', textAlign: 'left', fontWeight: 600, color: '#555', fontSize: '0.75rem', textTransform: 'uppercase', letterSpacing: '0.04em', whiteSpace: 'nowrap' }}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 && (
              <tr>
                <td colSpan={8} style={{ padding: '1.5rem', textAlign: 'center', color: '#888', fontSize: '0.85rem' }}>
                  No companies match this filter.
                </td>
              </tr>
            )}
            {filtered.map((row, i) => {
              const conviction = CONVICTION_META[row.conviction] || CONVICTION_META.pending;
              return (
                <tr
                  key={row.id}
                  style={{ borderBottom: '1px solid #f0f0f0', background: i % 2 === 0 ? '#fff' : '#fafafa', cursor: 'pointer' }}
                  onClick={() => window.open(`/partners/${row.id}`, '_blank')}
                >
                  <td style={{ padding: '0.6rem 0.75rem', fontWeight: 600, color: '#000' }}>
                    {STAGE_ICON[row.pipelineStage] || ''} {row.name}
                    {row.employmentFlag === 'CONTACT_MOVED' && (
                      <span style={{ marginLeft: '0.4rem', fontSize: '0.72rem', color: '#c00' }}>⚠️ moved</span>
                    )}
                  </td>
                  <td style={{ padding: '0.6rem 0.75rem' }}>
                    <span style={{ padding: '2px 8px', borderRadius: '10px', background: '#f0f0f0', color: TYPE_COLORS[row.partnerType] || '#555', fontSize: '0.75rem', fontWeight: 600 }}>
                      {row.partnerType}
                    </span>
                  </td>
                  <td style={{ padding: '0.6rem 0.75rem', color: '#555' }}>{row.region}</td>
                  <td style={{ padding: '0.6rem 0.75rem', color: '#333' }}>
                    {row.contactName || '—'}
                    {row.contactTitle && (
                      <div style={{ fontSize: '0.72rem', color: '#999' }}>{row.contactTitle}</div>
                    )}
                  </td>
                  <td style={{ padding: '0.6rem 0.75rem', textAlign: 'center', color: '#555' }}>{row.emailCount}</td>
                  <td style={{ padding: '0.6rem 0.75rem', color: '#555', whiteSpace: 'nowrap' }}>{fmt(row.firstSentAt)}</td>
                  <td style={{ padding: '0.6rem 0.75rem' }}>
                    <span style={{
                      padding: '2px 8px', borderRadius: '10px', fontSize: '0.75rem', fontWeight: 600,
                      background: conviction.bg, color: conviction.color,
                    }}>
                      {conviction.label}
                    </span>
                  </td>
                  <td style={{ padding: '0.6rem 0.75rem', color: '#555' }}>{row.pipelineStage.replace(/_/g, ' ')}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <p style={{ marginTop: '1rem', fontSize: '0.76rem', color: '#bbb', textAlign: 'center' }}>
        COARE Holdings · Confidential BD Record · Click any row to open the partner file
      </p>

      <style>{`
        @media print {
          button { display: none !important; }
          a { display: none !important; }
          main { background: #fff !important; padding: 0 !important; }
        }
      `}</style>
    </main>
  );
}
