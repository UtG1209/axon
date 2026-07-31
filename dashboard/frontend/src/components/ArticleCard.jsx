import { useState } from 'react';
import AddToLearnModal from './AddToLearnModal';

function formatDate(iso) {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export default function ArticleCard({ article, companySlug }) {
  const [modalOpen, setModalOpen] = useState(false);
  const dateLabel = formatDate(article.publishedAt);

  return (
    <>
      <div className="flex h-full flex-col rounded-lg border border-slate-200 bg-white p-4 transition hover:border-slate-300 hover:shadow-sm">
        <a
          href={article.url}
          target="_blank"
          rel="noopener noreferrer"
          className="flex-1"
        >
          <h3 className="text-base font-semibold leading-snug text-slate-900">
            {article.title}
          </h3>
          {article.summary ? (
            <p className="mt-2 text-sm leading-relaxed text-slate-600">
              {article.summary}
            </p>
          ) : null}
        </a>
        <div className="mt-auto flex items-center justify-between pt-3 text-xs text-slate-400">
          <span>
            {article.source ? article.source : 'Unknown source'}
            {dateLabel ? ` · ${dateLabel}` : null}
          </span>
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="ml-2 shrink-0 rounded-full border border-slate-200 px-2 py-0.5 text-xs text-slate-500 transition-colors hover:border-blue-400 hover:text-blue-600"
            aria-label="Add to Learning Hub"
          >
            + Learn
          </button>
        </div>
      </div>

      <AddToLearnModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        article={article}
        companySlug={companySlug}
      />
    </>
  );
}
