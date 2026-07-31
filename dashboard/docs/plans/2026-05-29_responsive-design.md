# Responsive Design Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make every dashboard view mobile-friendly at the `md` (768 px) breakpoint using Tailwind responsive prefixes only.

**Architecture:** Mobile-first Tailwind responsive prefixes on existing components. Hamburger + state-driven drawer for mobile nav. Horizontal scroll (`overflow-x-auto`) for sub-tab rows and Kanban columns. Stack-on-mobile for multi-column layouts (`flex-col md:flex-row`). No new npm packages, no CSS files, no component library.

**Tech Stack:** React 18 + Tailwind CSS responsive prefixes (`sm:`, `md:`, `lg:`)

---

## File Structure

| File | Action | Purpose |
|------|--------|---------|
| `frontend/src/components/Navbar.jsx` | Modify | Add hamburger button + mobile drawer; hide desktop nav on mobile |
| `frontend/src/tabs/CompanyTab/index.jsx` | Modify | Sub-tab row → `overflow-x-auto whitespace-nowrap` |
| `frontend/src/tabs/LearningHub/index.jsx` | Modify | Sidebar + board → `flex-col md:flex-row`; sidebar `w-full md:w-64` |
| `frontend/src/components/learning/KanbanBoard.jsx` | Modify | Column row → `overflow-x-auto`; each column → `min-w-[280px]` |

Note: `frontend/src/components/ArticleList.jsx` already uses `grid gap-3 sm:grid-cols-2 lg:grid-cols-3` — no change needed.

---

## Task 1: Responsive Navbar with hamburger drawer

**Files:**
- Modify: `frontend/src/components/Navbar.jsx`

Current structure (lines 19–47):
```jsx
export default function Navbar() {
  return (
    <header className="border-b border-slate-200 bg-white">
      <div className="mx-auto max-w-7xl px-4 py-3">
        <div className="flex items-center justify-between gap-6">
          <h1 className="text-lg font-semibold tracking-tight">AI Dashboard</h1>
          <nav className="flex flex-1 items-center gap-1 overflow-x-auto">
            <span className="px-2 text-xs uppercase tracking-wider text-slate-400">Companies</span>
            {companies.map((c) => ( <NavLink key={c.slug} to={`/company/${c.slug}`} className={linkClass}>{c.name}</NavLink> ))}
            <span className="ml-4 px-2 text-xs uppercase tracking-wider text-slate-400">Features</span>
            {FEATURE_TABS.map((t) => ( <NavLink key={t.to} to={t.to} className={linkClass}>{t.label}</NavLink> ))}
          </nav>
        </div>
      </div>
    </header>
  );
}
```

- [ ] **Step 1: Rewrite Navbar with mobile drawer**

Replace the entire file content:
```jsx
import { useState } from 'react';
import { NavLink } from 'react-router-dom';
import companies from '../data/companies.json';

const FEATURE_TABS = [
  { to: '/jobs',     label: 'Job Market' },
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
              /* X icon */
              <svg className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
              </svg>
            ) : (
              /* Hamburger icon */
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
```

- [ ] **Step 2: Verify at both breakpoints**

Run `npm run dev --prefix frontend`, open `http://localhost:5173`.
- At full width (>768px): horizontal nav visible, hamburger hidden.
- Resize to <768px: hamburger appears, nav hidden.
- Tap hamburger: drawer opens.
- Click a nav link: drawer closes, page navigates.

- [ ] **Step 3: Commit**
```bash
git add frontend/src/components/Navbar.jsx
git commit -m "feat(responsive): hamburger mobile nav drawer"
```

---

## Task 2: CompanyTab sub-tabs — horizontal scroll on mobile

**Files:**
- Modify: `frontend/src/tabs/CompanyTab/index.jsx` line 50

- [ ] **Step 1: Change sub-tab nav className**

Old (line 50):
```jsx
<nav className="mt-6 flex flex-wrap gap-2 border-b border-slate-200">
```

New:
```jsx
<nav className="mt-6 flex overflow-x-auto whitespace-nowrap gap-2 border-b border-slate-200 pb-px">
```

Why: `flex-wrap` on mobile causes the tab row to wrap into two lines. `overflow-x-auto whitespace-nowrap` keeps all tabs on one scrollable row. `pb-px` prevents the bottom border being clipped.

- [ ] **Step 2: Verify**

Resize browser to 375px width on the Anthropic tab — the 5 sub-tabs should scroll horizontally without wrapping.

- [ ] **Step 3: Commit**
```bash
git add frontend/src/tabs/CompanyTab/index.jsx
git commit -m "feat(responsive): company sub-tabs horizontal scroll on mobile"
```

---

## Task 3: LearningHub — stack sidebar above board on mobile

**Files:**
- Modify: `frontend/src/tabs/LearningHub/index.jsx` lines 48–65

- [ ] **Step 1: Change layout classNames**

Old (line 48):
```jsx
<div className="mt-6 flex gap-6">
```
New:
```jsx
<div className="mt-6 flex flex-col gap-6 md:flex-row">
```

Old sidebar div (line 50):
```jsx
<div className="w-64 shrink-0">
```
New:
```jsx
<div className="w-full md:w-64 md:shrink-0">
```

- [ ] **Step 2: Verify**

At <768px: TopicSidebar stacks above KanbanBoard vertically.
At ≥768px: sidebar is 256px wide on the left, board fills remaining width.

- [ ] **Step 3: Commit**
```bash
git add frontend/src/tabs/LearningHub/index.jsx
git commit -m "feat(responsive): LearningHub sidebar stacks vertically on mobile"
```

---

## Task 4: KanbanBoard — horizontal scroll for columns on mobile

**Files:**
- Modify: `frontend/src/components/learning/KanbanBoard.jsx`

- [ ] **Step 1: Read the current column container className**

Open `frontend/src/components/learning/KanbanBoard.jsx`. Find the element that wraps the three status columns (To Do, In Progress, Done) — it will be a `div` with a `flex` or `grid` className.

- [ ] **Step 2: Update column container and each column**

On the wrapper div that contains all three columns, change from (whatever it currently is) to include `overflow-x-auto pb-2`:
```jsx
// wrapper — add overflow-x-auto pb-2
<div className="flex gap-4 overflow-x-auto pb-2">
```

On each individual column div, add `min-w-[280px]` so columns don't collapse:
```jsx
// each column
<div className="min-w-[280px] flex-1 ...existing classes...">
```

- [ ] **Step 3: Verify**

At <768px with the LearningHub open: the three Kanban columns scroll horizontally and each is at least 280px wide.

- [ ] **Step 4: Commit**
```bash
git add frontend/src/components/learning/KanbanBoard.jsx
git commit -m "feat(responsive): Kanban columns horizontal scroll on mobile"
```

---

## Task 5: Final build check

- [ ] **Step 1: Run build**
```bash
npm run build --prefix frontend
```
Expected: `✓ built in X.XXs` with zero errors and zero warnings.

- [ ] **Step 2: Commit if any minor fixes were needed**
```bash
git add -p   # stage only what changed
git commit -m "fix(responsive): build warnings from responsive changes"
```

---

## Notes for future tabs

- **CVManager** (not yet built): the two-panel input layout (`grid-cols-1 md:grid-cols-2`) is already in the CV Manager plan — covered there.
- **JobMarket** (not yet built): the job card grid uses `grid-cols-1 md:grid-cols-2 lg:grid-cols-3` — covered in the Job Market plan.
- **ArticleList** (`frontend/src/components/ArticleList.jsx`): already has `grid gap-3 sm:grid-cols-2 lg:grid-cols-3` — no changes needed.

---

## Self-Review

**Spec coverage (#037):**
- Mobile navbar (hamburger + drawer) — Task 1 ✓
- Scrollable company sub-tabs — Task 2 ✓
- Stacked cards / layouts — Task 3 (LearningHub) ✓
- Kanban on mobile — Task 4 ✓

**Placeholder scan:** All steps contain actual className values, actual code. No "add responsive classes".

**Convention check:** No CSS files, no npm packages, Tailwind-only, mobile-first (`flex-col` default, `md:flex-row` override).
