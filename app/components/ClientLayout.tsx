'use client';

import { usePathname } from 'next/navigation';
import SideNav, { SIDEBAR_WIDTH } from './SideNav';

// Pages that should render without the sidebar (full-screen)
const NO_SIDEBAR = ['/login'];

export default function ClientLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const hideSidebar = NO_SIDEBAR.some(p => pathname === p || pathname.startsWith(p + '/'));

  if (hideSidebar) {
    return <>{children}</>;
  }

  return (
    <div style={{ display: 'flex', minHeight: '100vh' }}>
      <SideNav />
      <main style={{
        marginLeft: `${SIDEBAR_WIDTH}px`,
        flex: 1,
        minHeight: '100vh',
        background: '#f5f5f5',
        overflowX: 'hidden',
      }}>
        {children}
      </main>
    </div>
  );
}
