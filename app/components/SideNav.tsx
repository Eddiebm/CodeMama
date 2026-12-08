'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';

const NAV_GROUPS = [
  {
    label: 'BD Workflow',
    links: [
      { href: '/',          icon: '⚡', label: 'Outreach'      },
      { href: '/partners',  icon: '🏢', label: 'Partners'      },
      { href: '/pipeline',  icon: '📊', label: 'Pipeline'      },
      { href: '/reports',   icon: '📋', label: 'Reports'       },
    ],
  },
  {
    label: 'Tools',
    links: [
      { href: '/apollo',    icon: '🔍', label: 'Source'        },
      { href: '/deals',     icon: '🤝', label: 'Deals'         },
      { href: '/news',      icon: '📰', label: 'Intelligence'  },
      { href: '/drafts',    icon: '✉️',  label: 'Drafts'        },
      { href: '/programs',  icon: '🗂️',  label: 'Programs'      },
    ],
  },
  {
    label: 'System',
    links: [
      { href: '/settings',  icon: '⚙️',  label: 'Settings'     },
    ],
  },
];

export const SIDEBAR_WIDTH = 200;

export default function SideNav() {
  const pathname = usePathname();
  const router   = useRouter();

  async function handleLogout() {
    await fetch('/api/auth/logout', { method: 'POST' });
    router.push('/login');
    router.refresh();
  }

  return (
    <aside style={{
      position: 'fixed',
      top: 0,
      left: 0,
      width: `${SIDEBAR_WIDTH}px`,
      height: '100vh',
      background: '#0d0d0d',
      display: 'flex',
      flexDirection: 'column',
      zIndex: 100,
      borderRight: '1px solid #1e1e1e',
      overflowY: 'auto',
    }}>
      {/* Logo */}
      <div style={{ padding: '1.25rem 1rem 1rem', borderBottom: '1px solid #1e1e1e' }}>
        <Link href="/" style={{ textDecoration: 'none', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <span style={{ fontSize: '1.1rem' }}>🧬</span>
          <div>
            <div style={{ fontWeight: 700, fontSize: '0.9rem', color: '#fff', letterSpacing: '0.06em' }}>GPCE</div>
            <div style={{ fontSize: '0.62rem', color: '#555', letterSpacing: '0.04em', marginTop: '1px' }}>COARE Holdings</div>
          </div>
        </Link>
      </div>

      {/* Nav groups */}
      <nav style={{ flex: 1, padding: '0.75rem 0' }}>
        {NAV_GROUPS.map(group => (
          <div key={group.label} style={{ marginBottom: '0.25rem' }}>
            <div style={{
              padding: '0.4rem 1rem 0.2rem',
              fontSize: '0.62rem',
              fontWeight: 700,
              letterSpacing: '0.1em',
              textTransform: 'uppercase',
              color: '#3a3a3a',
            }}>
              {group.label}
            </div>
            {group.links.map(({ href, icon, label }) => {
              const active = href === '/' ? pathname === '/' : pathname === href || pathname.startsWith(href + '/');
              return (
                <Link
                  key={href}
                  href={href}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.6rem',
                    padding: '0.45rem 1rem',
                    textDecoration: 'none',
                    fontSize: '0.85rem',
                    fontWeight: active ? 600 : 400,
                    color: active ? '#fff' : '#777',
                    background: active ? '#1a1a1a' : 'transparent',
                    borderLeft: `3px solid ${active ? '#fff' : 'transparent'}`,
                    borderRadius: '0 6px 6px 0',
                    marginRight: '0.5rem',
                    transition: 'all 0.12s',
                  }}
                >
                  <span style={{ fontSize: '0.95rem', opacity: active ? 1 : 0.6 }}>{icon}</span>
                  {label}
                </Link>
              );
            })}
          </div>
        ))}
      </nav>

      {/* Sign out */}
      <div style={{ padding: '0.75rem 1rem', borderTop: '1px solid #1e1e1e' }}>
        <button
          onClick={handleLogout}
          style={{
            width: '100%',
            padding: '0.4rem 0.75rem',
            background: 'transparent',
            border: '1px solid #222',
            color: '#555',
            fontSize: '0.78rem',
            borderRadius: '6px',
            cursor: 'pointer',
            textAlign: 'left',
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem',
          }}
        >
          <span>↩</span> Sign out
        </button>
      </div>
    </aside>
  );
}
