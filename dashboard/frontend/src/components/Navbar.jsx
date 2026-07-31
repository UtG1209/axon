import { useState } from 'react';
import { NavLink } from 'react-router-dom';
import companies from '../data/companies.json';

const FEATURE_TABS = [
  { to: '/learning', label: 'Learning Hub' },
  { to: '/cv',       label: 'CV Manager' },
  { to: '/deploy',   label: 'Deployment Lab' },
];

const linkClass = ({ isActive }) =>
  [
    'px-3 py-2 text-sm transition-colors whitespace-nowrap',
    isActive
      ? 'font-bold border-b-2 border-slate-900 text-slate-900'
      : 'text-slate-600 hover:text-slate-900',
  ].join(' ');

const drawerLinkClass = ({ isActive }) =>
  [
    'block px-3 py-2 rounded text-sm transition-colors',
    isActive
      ? 'font-bold bg-slate-100 text-slate-900'
      : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900',
  ].join(' ');

export default function Navbar() {
  const [open, setOpen] = useState(false);

  return (
    <header className="border-b border-slate-200 bg-white">
      <div className="mx-auto max-w-7xl px-4 py-3">
        <div className="flex items-center justify-between gap-6">
          <h1 className="text-lg font-semibold tracking-tight">AI Dashboard</h1>

          {/* Desktop nav — hidden on mobile */}
          <nav className="hidden md:flex flex-1 items-center gap-1 overflow-x-auto">
            <span className="px-2 text-xs uppercase tracking-wider text-slate-400">
              Companies
            </span>
            {companies.map((c) => (
              <NavLink key={c.slug} to={`/company/${c.slug}`} className={linkClass}>
                {c.name}
              </NavLink>
            ))}
            <span className="ml-4 px-2 text-xs uppercase tracking-wider text-slate-400">
              Features
            </span>
            {FEATURE_TABS.map((t) => (
              <NavLink key={t.to} to={t.to} className={linkClass}>
                {t.label}
              </NavLink>
            ))}
          </nav>

          {/* Hamburger — visible on mobile only */}
          <button
            type="button"
            className="md:hidden p-2 rounded text-slate-600 hover:text-slate-900 hover:bg-slate-50"
            aria-label={open ? 'Close menu' : 'Open menu'}
            onClick={() => setOpen((v) => !v)}
          >
            {open ? (
              <svg className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
              </svg>
            ) : (
              <svg className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16M4 12h16M4 18h16" />
              </svg>
            )}
          </button>
        </div>
      </div>

      {/* Mobile drawer */}
      {open && (
        <nav className="md:hidden border-t border-slate-200 bg-white px-4 pb-4 pt-2">
          <p className="px-3 py-1 text-xs uppercase tracking-wider text-slate-400">
            Companies
          </p>
          {companies.map((c) => (
            <NavLink
              key={c.slug}
              to={`/company/${c.slug}`}
              className={drawerLinkClass}
              onClick={() => setOpen(false)}
            >
              {c.name}
            </NavLink>
          ))}
          <p className="mt-3 px-3 py-1 text-xs uppercase tracking-wider text-slate-400">
            Features
          </p>
          {FEATURE_TABS.map((t) => (
            <NavLink
              key={t.to}
              to={t.to}
              className={drawerLinkClass}
              onClick={() => setOpen(false)}
            >
              {t.label}
            </NavLink>
          ))}
        </nav>
      )}
    </header>
  );
}
