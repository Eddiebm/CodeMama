'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';

const FIELDS: { key: string; label: string; hint: string; rows?: number }[] = [
  { key: 'company',          label: 'Your Company',         hint: 'e.g. COARE Holdings' },
  { key: 'sender',           label: 'Sender Name',          hint: 'e.g. Eddie Bannerman-Menson' },
  { key: 'senderTitle',      label: 'Sender Title',         hint: 'e.g. EVP, Business Development' },
  { key: 'indication',       label: 'Indication / Target',  hint: 'e.g. High-Grade Serous Ovarian Cancer (HGSOC)' },
  { key: 'stage',            label: 'Stage',                hint: 'e.g. Advanced Preclinical / IND-Enabling' },
  { key: 'programType',      label: 'Program Type',         hint: 'e.g. DCLK1-Targeted CAR-T Platform' },
  { key: 'emailScope',       label: 'Email Scope',          hint: 'One sentence describing the outreach goal', rows: 2 },
  { key: 'goalDescription',  label: 'Goal Description',     hint: 'What outcome are you seeking?', rows: 2 },
  { key: 'forbiddenTopics',  label: 'Forbidden Topics',     hint: 'Comma-separated topics the AI must not mention', rows: 2 },
  { key: 'clinicalContext',  label: 'Clinical Context',     hint: 'Medical/scientific background for personalisation', rows: 3 },
  { key: 'marketContext',    label: 'Market Context',       hint: 'Market size, unmet need, growth drivers', rows: 3 },
  { key: 'partnerHook',      label: 'Partner Hook',         hint: 'How to angle the pitch for different partner types', rows: 3 },
  { key: 'investorPitch',    label: 'Investor Pitch',       hint: 'Capital / strategic pitch for investor targets', rows: 3 },
  { key: 'investorMarketHook', label: 'Investor Market Hook', hint: 'Market angle for investor emails', rows: 2 },
  { key: 'investorMilestones', label: 'Investor Milestones',  hint: 'Key value inflection points', rows: 2 },
];

const EMPTY: Record<string, string> = Object.fromEntries(FIELDS.map(f => [f.key, '']));

interface Props {
  programId?: string;
  initialName?: string;
  initialSlug?: string;
  initialConfig?: Record<string, string>;
}

export default function ProgramForm({ programId, initialName = '', initialSlug = '', initialConfig = {} }: Props) {
  const router = useRouter();
  const isEdit = !!programId;

  const [name, setName]   = useState(initialName);
  const [slug, setSlug]   = useState(initialSlug);
  const [config, setConfig] = useState<Record<string, string>>({ ...EMPTY, ...initialConfig });
  const [saving, setSaving] = useState(false);
  const [error, setError]  = useState('');

  function handleNameChange(v: string) {
    setName(v);
    if (!isEdit) {
      setSlug(v.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''));
    }
  }

  async function save() {
    setSaving(true);
    setError('');
    const url    = isEdit ? `/api/programs/${programId}` : '/api/programs';
    const method = isEdit ? 'PATCH' : 'POST';

    const res = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, slug, config }),
    });

    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      setError(body.error ?? 'Save failed');
      setSaving(false);
      return;
    }

    router.push('/programs');
    router.refresh();
  }

  const inp = (multiline = false, rows = 1): React.CSSProperties => ({
    width: '100%', boxSizing: 'border-box',
    padding: '0.5rem 0.75rem',
    border: '1px solid #d1d5db', borderRadius: '6px',
    fontSize: '0.88rem', fontFamily: 'system-ui, sans-serif',
    background: '#fff', color: '#111',
    resize: multiline ? 'vertical' : undefined,
    minHeight: multiline ? `${rows * 1.6 + 1.2}rem` : undefined,
  });

  return (
    <div style={{ maxWidth: '720px', margin: '0 auto', padding: '2rem', fontFamily: 'system-ui, sans-serif' }}>
      <div style={{ marginBottom: '1.75rem' }}>
        <a href="/programs" style={{ color: '#888', fontSize: '0.82rem', textDecoration: 'none' }}>← Programs</a>
        <h1 style={{ fontSize: '1.35rem', fontWeight: 700, margin: '0.5rem 0 0.2rem' }}>
          {isEdit ? 'Edit Program' : 'New Program'}
        </h1>
        <p style={{ color: '#666', fontSize: '0.85rem', margin: 0 }}>
          The AI uses these details to write every outreach letter for this program.
        </p>
      </div>

      {/* Program identity */}
      <div style={{ background: '#fff', border: '1px solid #e5e5e5', borderRadius: '10px', padding: '1.25rem', marginBottom: '1rem' }}>
        <h2 style={{ fontSize: '0.9rem', fontWeight: 700, margin: '0 0 0.85rem', color: '#000' }}>Program Identity</h2>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.85rem' }}>
          <div>
            <label style={{ fontSize: '0.78rem', fontWeight: 600, color: '#555', display: 'block', marginBottom: '0.3rem' }}>Display Name *</label>
            <input style={inp()} value={name} onChange={e => handleNameChange(e.target.value)} placeholder="e.g. HGSOC / DCLK1 CAR-T" />
          </div>
          <div>
            <label style={{ fontSize: '0.78rem', fontWeight: 600, color: '#555', display: 'block', marginBottom: '0.3rem' }}>Slug (URL key) *</label>
            <input style={{ ...inp(), background: isEdit ? '#f5f5f5' : '#fff' }} value={slug} onChange={e => setSlug(e.target.value)} placeholder="hgsoc" readOnly={isEdit} />
          </div>
        </div>
      </div>

      {/* Letter config */}
      <div style={{ background: '#fff', border: '1px solid #e5e5e5', borderRadius: '10px', padding: '1.25rem', marginBottom: '1.25rem' }}>
        <h2 style={{ fontSize: '0.9rem', fontWeight: 700, margin: '0 0 0.85rem', color: '#000' }}>Letter Template Config</h2>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
          {FIELDS.map(f => (
            <div key={f.key}>
              <label style={{ fontSize: '0.78rem', fontWeight: 600, color: '#555', display: 'block', marginBottom: '0.3rem' }}>
                {f.label}
              </label>
              {f.rows && f.rows > 1 ? (
                <textarea
                  style={inp(true, f.rows)}
                  rows={f.rows}
                  placeholder={f.hint}
                  value={config[f.key] ?? ''}
                  onChange={e => setConfig(c => ({ ...c, [f.key]: e.target.value }))}
                />
              ) : (
                <input
                  style={inp()}
                  placeholder={f.hint}
                  value={config[f.key] ?? ''}
                  onChange={e => setConfig(c => ({ ...c, [f.key]: e.target.value }))}
                />
              )}
            </div>
          ))}
        </div>
      </div>

      {error && <p style={{ color: '#c00', fontSize: '0.85rem', marginBottom: '0.75rem' }}>⚠ {error}</p>}

      <div style={{ display: 'flex', gap: '0.75rem' }}>
        <button
          onClick={save}
          disabled={saving || !name.trim() || !slug.trim()}
          style={{ padding: '0.55rem 1.4rem', background: '#000', color: '#fff', border: 'none', borderRadius: '7px', fontWeight: 600, fontSize: '0.9rem', cursor: saving ? 'wait' : 'pointer', opacity: saving ? 0.7 : 1 }}
        >
          {saving ? 'Saving…' : isEdit ? 'Save Changes' : 'Create Program'}
        </button>
        <a href="/programs" style={{ padding: '0.55rem 1.1rem', border: '1px solid #e0e0e0', borderRadius: '7px', color: '#555', textDecoration: 'none', fontSize: '0.9rem' }}>
          Cancel
        </a>
      </div>
    </div>
  );
}
