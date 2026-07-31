import ArticleCard from './ArticleCard';

export default function ArticleList({ category, articles, loading, error, companySlug }) {
  if (error) {
    return (
      <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">
        Failed to load news: {error}
      </div>
    );
  }

  if (loading && (!articles || articles.length === 0)) {
    return (
      <div className="rounded-lg border border-dashed border-slate-300 bg-white p-8 text-center text-slate-500">
        Loading {category} news…
      </div>
    );
  }

  const filtered = (articles || []).filter((a) => a.category === category);
  if (filtered.length === 0) {
    return (
      <div className="rounded-lg border border-dashed border-slate-300 bg-white p-8 text-center text-slate-500">
        No {category} news yet.
      </div>
    );
  }

  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {filtered.map((a) => (
        <ArticleCard key={a.id} article={a} companySlug={companySlug} />
      ))}
    </div>
  );
}
