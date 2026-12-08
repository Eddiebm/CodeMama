'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';

type Program = {
  id: string;
  name: string;
  slug: string;
  active: boolean;
  partnerCount: number;
  pendingDrafts: number;
  createdAt: string;
  config: { indication?: string; company?: string };
};

export default function ProgramsPage() {
  const [programs, setPrograms] = useState<Program[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch('/api/programs').then(r => r.json()).then(data => { setPrograms(data); setLoading(false); });
  }, []);

  async function toggleActive(id: string, current: boolean) {
    await fetch(`/api/programs/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ active: !current }),
    });
    setPrograms(prev => prev.map(p => p.id === id ? { ...p, active: !current } : p));
  }

  return (
    <main style={{ fontFamily: 'system-ui, sans-serif', minHeight: '100vh', background: '#f5f5f5', padding: '2rem' }}>
      <div style={{ maxWidth: '820px', margin: '0 auto' }}>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', marginBottom: '1.5rem' }}>
          <div>
            <h1 style={{ fontSize: '1.4rem', fontWeight: 700, color: '#000', margin: '0 0 0.2rem' }}>BD Programs</h1>
            <p style={{ color: '#666', fontSize: '0.85rem', margin: 0 }}>
              Each program has its own target list, letter template, and daily outreach queue.
            </p>
          </div>
          <Link href="/programs/new" style={{ padding: '0.5rem 1.1rem', background: '#000', color: '#fff', borderRadius: '7px', textDecoration: 'none', fontWeight: 600, fontSize: '0.85rem' }}>
            + New Program
          </Link>
        </div>

        {loading && <p style={{ color: '#999', fontSize: '0.9rem' }}>Loading…</p>}

        {!loading && programs.length === 0 && (
          <div style={{ background: '#fff', border: '1px solid #e5e5e5', borderRadius: '10px', padding: '2.5rem', textAlign: 'center', color: '#999' }}>
            No programs yet. <Link href="/programs/new" style={{ color: '#000' }}>Create your first one.</Link>
          </div>
        )}

        {programs.map(p => (
          <div key={p.id} style={{ background: '#fff', border: '1px solid #e5e5e5', borderRadius: '12px', padding: '1.3rem 1.4rem', marginBottom: '0.85rem', display: 'flex', alignItems: 'center', gap: '1rem' }}>

            {/* Active dot */}
            <div style={{ width: '10px', height: '10px', borderRadius: '50%', background: p.active ? '#22c55e' : '#d1d5db', flexShrink: 0 }} />

            {/* Info */}
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontWeight: 700, fontSize: '0.95rem', color: '#000' }}>{p.name}</div>
              <div style={{ fontSize: '0.78rem', color: '#888', marginTop: '0.15rem' }}>
                {p.config.indication ?? '—'} · {p.partnerCount.toLocaleString()} targets
                {p.pendingDrafts > 0 && (
                  <span style={{ marginLeft: '0.5rem', background: '#000', color: '#fff', padding: '1px 7px', borderRadius: '10px', fontSize: '0.7rem', fontWeight: 600 }}>
                    {p.pendingDrafts} pending
                  </span>
                )}
              </div>
            </div>

            {/* Actions */}
            <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', flexShrink: 0 }}>
              <button
                onClick={() => toggleActive(p.id, p.active)}
                style={{ padding: '0.3rem 0.8rem', border: '1px solid #e0e0e0', borderRadius: '5px', background: '#fff', color: '#555', fontSize: '0.78rem', cursor: 'pointer' }}
              >
                {p.active ? 'Pause' : 'Resume'}
              </button>
              <Link
                href={`/programs/${p.id}`}
                style={{ padding: '0.3rem 0.8rem', border: '1px solid #e0e0e0', borderRadius: '5px', background: '#fff', color: '#000', fontSize: '0.78rem', textDecoration: 'none', fontWeight: 600 }}
              >
                Edit
              </Link>
            </div>
          </div>
        ))}
      </div>
    </main>
  );
}
