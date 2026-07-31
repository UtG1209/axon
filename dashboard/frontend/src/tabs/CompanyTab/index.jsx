import { useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import companies from '../../data/companies.json';
import { useNews } from '../../hooks/useNews';
import ArticleList from '../../components/ArticleList';

const SUB_TABS = [
  { key: 'models',       label: 'Models' },
  { key: 'products',     label: 'Products' },
  { key: 'developments', label: 'Developments' },
  { key: 'research',     label: 'Research' },
  { key: 'funding',      label: 'Funding' },
];

export default function CompanyTab() {
  const { slug } = useParams();
  const company = useMemo(
    () => companies.find((c) => c.slug === slug),
    [slug]
  );
  const [active, setActive] = useState('models');
  const { articles, loading, error } = useNews(slug);

  if (!company) {
    return (
      <section className="mx-auto max-w-7xl px-4 py-10">
        <h2 className="text-xl font-semibold">Unknown company: {slug}</h2>
        <p className="mt-2 text-slate-600">
          Add an entry for <code className="rounded bg-slate-100 px-1">{slug}</code>{' '}
          to <code className="rounded bg-slate-100 px-1">frontend/src/data/companies.json</code>.
        </p>
      </section>
    );
  }

  return (
    <section className="mx-auto max-w-7xl px-4 py-6">
      <header className="flex items-center gap-3">
        <span
          aria-hidden
          className="inline-block h-3 w-3 rounded-full"
          style={{ backgroundColor: company.color }}
        />
        <h2 className="text-2xl font-semibold">{company.name}</h2>
      </header>
      <p className="mt-1 text-sm text-slate-500">
        Query: <code className="rounded bg-slate-100 px-1">{company.newsQuery}</code>
      </p>

      <nav className="mt-6 flex overflow-x-auto whitespace-nowrap gap-2 border-b border-slate-200 pb-px">
        {SUB_TABS.map((t) => {
          const isActive = active === t.key;
          return (
            <button
              key={t.key}
              type="button"
              onClick={() => setActive(t.key)}
              className={[
                'px-3 py-2 text-sm transition-colors',
                isActive
                  ? 'font-bold border-b-2 border-slate-900 text-slate-900'
                  : 'text-slate-600 hover:text-slate-900',
              ].join(' ')}
            >
              {t.label}
            </button>
          );
        })}
      </nav>

      <div className="mt-6">
        <ArticleList
          category={active}
          articles={articles}
          loading={loading}
          error={error}
          companySlug={slug}
        />
      </div>
    </section>
  );
}
