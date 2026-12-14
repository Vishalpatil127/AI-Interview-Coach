import { Link, useLocation } from 'react-router-dom';

const links = [
  { label: 'Dashboard', href: '/dashboard' },
  { label: 'Learning Roadmap', href: '/learning-roadmap' },
  { label: 'Profile',   href: '/profile' },
  { label: 'Saved Questions', href: '/bookmarks' },
  { label: 'Reviews',   href: '/reviews' },
  { label: 'Support',   href: '/forgot-password' },
];

export default function Footer() {
  const { pathname } = useLocation();
  const inWorkspace = ['/dashboard', '/profile', '/learning-roadmap', '/bookmarks'].includes(pathname)
    || pathname.startsWith('/results/');

  return (
    <footer className={`border-t border-white/6 ${inWorkspace ? 'lg:pl-64' : ''}`} style={{ background: 'rgba(7,6,20,0.95)' }}>
      <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-5 px-4 py-8 sm:flex-row sm:px-6">
        {/* Brand */}
        <div className="flex items-center gap-3">
          <div className="h-7 w-7 rounded-lg bg-gradient-to-br from-indigo-500 to-purple-600 flex items-center justify-center text-white font-bold text-xs">AI</div>
          <span className="text-white font-semibold text-sm tracking-tight">Interview Coach</span>
        </div>

        {/* Links */}
        <nav aria-label="Footer navigation" className="flex flex-wrap items-center justify-center gap-x-5 gap-y-3">
          {links.map((l) => (
            <Link key={l.label} to={l.href} className="text-slate-500 text-xs hover:text-white transition-colors duration-200 sm:text-sm">
              {l.label}
            </Link>
          ))}
        </nav>

        {/* Copy */}
        <p className="text-slate-600 text-xs">
          © {new Date().getFullYear()} Interview Coach
        </p>
      </div>
    </footer>
  );
}
