import { NavLink, Outlet } from 'react-router-dom';
import { Icon } from './ui.jsx';
import { useAuth } from '../lib/auth.jsx';

export function Layout() {
  const { user } = useAuth();
  const tabs = [
    { to: '/', label: 'Hoje', icon: 'home', end: true },
    { to: '/registrar', label: 'Registrar', icon: 'plus' },
    ...(user?.role === 'admin' ? [{ to: '/admin', label: 'Curadoria', icon: 'shield' }] : []),
    { to: '/perfil', label: 'Perfil', icon: 'user' },
  ];
  return (
    <div className="mx-auto flex min-h-screen max-w-md flex-col bg-bg">
      <main className="flex-1 pb-24">
        <Outlet />
      </main>
      <nav className="fixed inset-x-0 bottom-0 z-20 mx-auto flex max-w-md justify-around border-t border-line bg-card px-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-2">
        {tabs.map((t) => (
          <NavLink
            key={t.to}
            to={t.to}
            end={t.end}
            className={({ isActive }) =>
              `flex w-20 flex-col items-center gap-0.5 text-[11px] ${isActive ? 'font-semibold text-brand' : 'text-muted'}`
            }
          >
            <Icon name={t.icon} />
            {t.label}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
