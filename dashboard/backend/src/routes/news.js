const express = require('express');
const path = require('path');
const { query } = require('../db');
const { enrichArticle } = require('../lib/llm');

const router = express.Router();

const companies = require(
  path.resolve(__dirname, '../../../frontend/src/data/companies.json')
);
const COMPANY_BY_SLUG = Object.fromEntries(companies.map((c) => [c.slug, c]));

const FETCH_TTL_MINUTES = 30;
const DISPLAY_TTL_DAYS = 7;
const NEWSDATA_ENDPOINT = 'https://newsdata.io/api/1/news';
const MAX_ARTICLES_PER_FETCH = 10;

async function readDisplayArticles(slug) {
  const { rows } = await query(
    `SELECT id, title, url, published_at, source, summary, category
       FROM news_cache
      WHERE company_slug = $1
        AND fetched_at > NOW() - INTERVAL '${DISPLAY_TTL_DAYS} days'
      ORDER BY published_at DESC NULLS LAST, fetched_at DESC
      LIMIT 100`,
    [slug]
  );
  return rows;
}

async function isFetchStale(slug) {
  const { rows } = await query(
    `SELECT 1 FROM news_cache
      WHERE company_slug = $1
        AND fetched_at > NOW() - INTERVAL '${FETCH_TTL_MINUTES} minutes'
      LIMIT 1`,
    [slug]
  );
  return rows.length === 0;
}

async function fetchFromNewsdata(newsQuery) {
  const apiKey = process.env.NEWSDATA_API_KEY;
  if (!apiKey) {
    throw new Error('NEWSDATA_API_KEY is not set in .env');
  }

  const url = new URL(NEWSDATA_ENDPOINT);
  url.searchParams.set('apikey', apiKey);
  url.searchParams.set('q', newsQuery);
  url.searchParams.set('language', 'en');

  const response = await fetch(url.toString());
  if (!response.ok) {
    const body = await response.text().catch(() => '');
    throw new Error(
      `Newsdata.io request failed: ${response.status} ${response.statusText} — ${body.slice(0, 200)}`
    );
  }
  const payload = await response.json();
  if (payload.status !== 'success' || !Array.isArray(payload.results)) {
    throw new Error(
      `Newsdata.io returned non-success payload: ${JSON.stringify(payload).slice(0, 200)}`
    );
  }

  return payload.results
    .filter((r) => r && r.title && r.link)
    .slice(0, MAX_ARTICLES_PER_FETCH)
    .map((r) => ({
      title: String(r.title).trim(),
      url: String(r.link).trim(),
      description: typeof r.description === 'string' ? r.description.trim() : '',
      source: typeof r.source_id === 'string' ? r.source_id : null,
      publishedAt: typeof r.pubDate === 'string' ? r.pubDate : null,
    }));
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function enrichAndUpsert(slug, rawArticles) {
  for (let i = 0; i < rawArticles.length; i++) {
    const article = rawArticles[i];
    // One Groq call per article (combined classify+summarize) at 4s intervals.
    // Free tier: 30 RPM → 10 articles × 1 call = 10 RPM, well within limit.
    if (i > 0) await sleep(4000);
    const { category, summary } = await enrichArticle(article.title, article.description);

    await query(
      `INSERT INTO news_cache
         (company_slug, title, url, published_at, source, summary, category, fetched_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, NOW())
       ON CONFLICT (url) DO UPDATE
         SET company_slug = EXCLUDED.company_slug,
             title        = EXCLUDED.title,
             published_at = EXCLUDED.published_at,
             source       = EXCLUDED.source,
             summary      = EXCLUDED.summary,
             category     = EXCLUDED.category,
             fetched_at   = NOW()`,
      [
        slug,
        article.title,
        article.url,
        article.publishedAt,
        article.source,
        summary,
        category,
      ]
    );
  }
}

function normaliseRow(row) {
  return {
    id: row.id,
    title: row.title,
    url: row.url,
    publishedAt:
      row.published_at instanceof Date
        ? row.published_at.toISOString()
        : row.published_at,
    source: row.source,
    summary: row.summary,
    category: row.category,
  };
}

router.get('/:slug', async (req, res, next) => {
  try {
    const { slug } = req.params;

    const company = COMPANY_BY_SLUG[slug];
    if (!company) {
      return res.status(404).json({ error: `Unknown company slug: ${slug}` });
    }

    const [articles, stale] = await Promise.all([
      readDisplayArticles(slug),
      isFetchStale(slug),
    ]);

    // Respond immediately with whatever is in the DB (up to 7 days old).
    res.json({
      slug,
      count: articles.length,
      articles: articles.map(normaliseRow),
      cached: !stale,
    });

    // Kick off a background refresh if the fetch TTL has expired.
    if (stale) {
      fetchFromNewsdata(company.newsQuery)
        .then((raw) => raw.length > 0 ? enrichAndUpsert(slug, raw) : null)
        .catch((err) => console.error(`[news] background refresh failed for ${slug}:`, err.message));
    }
  } catch (err) {
    next(err);
  }
});

module.exports = router;
