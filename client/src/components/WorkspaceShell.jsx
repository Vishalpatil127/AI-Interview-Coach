import { NavLink } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';

const navigation = [
  { to: '/dashboard', label: 'Dashboard', mobileLabel: 'Home', icon: '⌂', end: true },
  { to: '/learning-roadmap', label: 'Learning roadmap', mobileLabel: 'Learn', icon: '▤' },
  { to: '/bookmarks', label: 'Saved questions', mobileLabel: 'Saved', icon: '☆' },
  { to: '/profile', label: 'Profile', mobileLabel: 'Profile', icon: '◉' },
  { to: '/admin', label: 'Admin dashboard', mobileLabel: 'Admin', icon: '⌘', adminOnly: true },
];

function NavigationLink({ item, mobile = false }) {
  return (
    <NavLink
      to={item.to}
      end={item.end}
      className={({ isActive }) => `flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 ${
        mobile ? 'min-w-0 flex-1 flex-col gap-1 px-2 py-2 text-[11px]' : ''
      } ${
        isActive
          ? 'border border-indigo-400/20 bg-indigo-500/15 text-indigo-200'
          : 'border border-transparent text-slate-400 hover:bg-white/[.04] hover:text-white'
      }`}
    >
      <span aria-hidden="true" className={mobile ? 'text-lg leading-none' : 'w-5 text-center text-base'}>{item.icon}</span>
      <span className={mobile ? 'truncate' : ''}>{mobile ? item.mobileLabel : item.label}</span>
    </NavLink>
  );
}

export default function WorkspaceShell({ children }) {
  const { user, logout } = useAuth();
  const visibleNavigation = navigation.filter((item) => !item.adminOnly || user?.role === 'admin');

  return (
    <div className="min-h-screen bg-[#070614] text-white">
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-64 flex-col border-r border-white/[.07] bg-[#09081b]/95 px-4 py-6 backdrop-blur-xl lg:flex">
        <NavLink to="/dashboard" className="mb-9 flex items-center gap-3 rounded-xl px-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-purple-600 text-xs font-bold shadow-lg shadow-indigo-950/40">AI</span>
          <span className="font-semibold tracking-tight">Interview Coach</span>
        </NavLink>

        <p className="mb-3 px-3 text-[10px] font-semibold uppercase tracking-[.18em] text-slate-500">Workspace</p>
        <nav aria-label="Main navigation" className="space-y-1">
          {visibleNavigation.map((item) => <NavigationLink key={item.to} item={item} />)}
        </nav>

        <div className="mt-auto border-t border-white/[.07] pt-4">
          <div className="mb-3 flex items-center gap-3 px-2">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-indigo-500 to-purple-600 text-sm font-semibold">
              {user?.name?.[0]?.toUpperCase() || 'U'}
            </span>
            <span className="min-w-0">
              <span className="block truncate text-sm font-medium text-white">{user?.name || 'Your account'}</span>
              <span className="block truncate text-xs text-slate-500">{user?.email || 'Interview Coach'}</span>
            </span>
          </div>
          <button
            type="button"
            onClick={logout}
            className="w-full rounded-xl px-3 py-2.5 text-left text-sm text-slate-400 transition-colors hover:bg-white/[.04] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400"
          >
            Sign out
          </button>
        </div>
      </aside>

      <div className="min-h-screen pb-20 lg:pl-64 lg:pb-0">
        {children}
      </div>

      <nav aria-label="Main navigation" className="fixed inset-x-0 bottom-0 z-40 flex border-t border-white/10 bg-[#09081b]/95 px-2 pb-[env(safe-area-inset-bottom)] pt-2 backdrop-blur-xl lg:hidden">
        {visibleNavigation.map((item) => <NavigationLink key={item.to} item={item} mobile />)}
        <button
          type="button"
          onClick={logout}
          className="flex min-w-0 flex-1 flex-col items-center gap-1 rounded-xl px-2 py-2 text-[11px] text-slate-400 transition-colors hover:bg-white/[.04] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400"
        >
          <span aria-hidden="true" className="text-lg leading-none">↪</span>
          <span className="truncate">Sign out</span>
        </button>
      </nav>
    </div>
  );
}
