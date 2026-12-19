-- Cấu hình review/extraction dùng chung một flow Dify cho mọi source.
ALTER TABLE sources
  ADD COLUMN IF NOT EXISTS review_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS review_prompt TEXT,
  ADD COLUMN IF NOT EXISTS extraction_schema JSONB NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS review_prompt_version INTEGER NOT NULL DEFAULT 1;

-- Snapshot facts linh hoạt: giá, tồn kho, trạng thái, lịch khuyến mãi...
ALTER TABLE articles
  ADD COLUMN IF NOT EXISTS reviewed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS review_status VARCHAR(30) NOT NULL DEFAULT 'not_reviewed',
  ADD COLUMN IF NOT EXISTS review_score NUMERIC(5,4),
  ADD COLUMN IF NOT EXISTS review_reason TEXT,
  ADD COLUMN IF NOT EXISTS extracted_facts JSONB NOT NULL DEFAULT '{}';

CREATE INDEX IF NOT EXISTS articles_review_status_idx ON articles(source_id, review_status);
