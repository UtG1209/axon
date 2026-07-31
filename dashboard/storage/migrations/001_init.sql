-- AI Dashboard — initial schema

CREATE TABLE IF NOT EXISTS news_cache (
  id            SERIAL PRIMARY KEY,
  company_slug  TEXT        NOT NULL,
  title         TEXT        NOT NULL,
  url           TEXT        NOT NULL UNIQUE,
  published_at  TIMESTAMPTZ,
  source        TEXT,
  summary       TEXT,
  category      TEXT        CHECK (category IN ('models','products','developments','research','funding')),
  fetched_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_news_cache_company_slug ON news_cache (company_slug);
CREATE INDEX IF NOT EXISTS idx_news_cache_category     ON news_cache (category);
CREATE INDEX IF NOT EXISTS idx_news_cache_fetched_at   ON news_cache (fetched_at DESC);

CREATE TABLE IF NOT EXISTS bookmarks (
  id          SERIAL PRIMARY KEY,
  news_id     INTEGER     NOT NULL REFERENCES news_cache(id) ON DELETE CASCADE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (news_id)
);

CREATE TABLE IF NOT EXISTS cv_versions (
  id            SERIAL PRIMARY KEY,
  raw_cv        TEXT        NOT NULL,
  tailored_cv   TEXT,
  jd_snippet    TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS learning_topics (
  id           SERIAL PRIMARY KEY,
  name         TEXT NOT NULL UNIQUE,
  category     TEXT,
  description  TEXT
);

CREATE TABLE IF NOT EXISTS learning_tasks (
  id                  SERIAL PRIMARY KEY,
  topic_id            INTEGER     NOT NULL REFERENCES learning_topics(id) ON DELETE CASCADE,
  title               TEXT        NOT NULL,
  description         TEXT,
  resource_url        TEXT,
  status              TEXT        NOT NULL DEFAULT 'todo'
                      CHECK (status IN ('todo','in_progress','done')),
  source_type         TEXT        NOT NULL DEFAULT 'manual'
                      CHECK (source_type IN ('curriculum','news','manual')),
  reason              TEXT,
  source_article_url  TEXT,
  notes               TEXT,
  company_source      TEXT,
  added_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at        TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_learning_tasks_topic_id ON learning_tasks (topic_id);
CREATE INDEX IF NOT EXISTS idx_learning_tasks_status   ON learning_tasks (status);

CREATE TABLE IF NOT EXISTS learning_task_resources (
  id        SERIAL PRIMARY KEY,
  task_id   INTEGER     NOT NULL REFERENCES learning_tasks(id) ON DELETE CASCADE,
  url       TEXT        NOT NULL,
  title     TEXT,
  notes     TEXT,
  saved_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_learning_task_resources_task_id ON learning_task_resources (task_id);

CREATE TABLE IF NOT EXISTS job_cache (
  id          SERIAL PRIMARY KEY,
  title       TEXT        NOT NULL,
  company     TEXT,
  location    TEXT,
  remote      BOOLEAN     NOT NULL DEFAULT FALSE,
  salary_min  NUMERIC,
  salary_max  NUMERIC,
  url         TEXT        NOT NULL UNIQUE,
  fetched_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_job_cache_fetched_at ON job_cache (fetched_at DESC);
