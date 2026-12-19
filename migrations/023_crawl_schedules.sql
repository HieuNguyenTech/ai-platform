CREATE TABLE crawl_schedules (
  id UUID PRIMARY KEY,
  source_id VARCHAR(100) NOT NULL REFERENCES sources(source_id) ON DELETE CASCADE,
  enabled BOOLEAN NOT NULL DEFAULT TRUE,
  time VARCHAR(5) NOT NULL DEFAULT '02:00',
  days VARCHAR(20) NOT NULL DEFAULT 'daily',
  url TEXT NOT NULL,
  max_pages INTEGER NOT NULL DEFAULT 30 CHECK (max_pages BETWEEN 1 AND 30),
  ai_review BOOLEAN NOT NULL DEFAULT TRUE,
  review_prompt TEXT,
  keep_daily_versions BOOLEAN NOT NULL DEFAULT TRUE,
  next_run_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX crawl_schedules_due_idx ON crawl_schedules(enabled, next_run_at);

CREATE TABLE crawl_schedule_runs (
  id UUID PRIMARY KEY,
  schedule_id UUID NOT NULL REFERENCES crawl_schedules(id) ON DELETE CASCADE,
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ,
  status VARCHAR(20) NOT NULL DEFAULT 'running',
  result JSONB NOT NULL DEFAULT '{}',
  error_message TEXT
);
