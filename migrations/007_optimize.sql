-- Tìm từ khóa không phân biệt dấu (tiếng Việt): cột tsv có sẵn + index GIN.
CREATE EXTENSION IF NOT EXISTS unaccent;
CREATE OR REPLACE FUNCTION immutable_unaccent(text) RETURNS text
  LANGUAGE sql IMMUTABLE PARALLEL SAFE STRICT AS $$ SELECT public.unaccent('public.unaccent'::regdictionary, $1) $$;

ALTER TABLE article_chunks
  ADD COLUMN embed_hash VARCHAR(64),
  ADD COLUMN tsv tsvector GENERATED ALWAYS AS (to_tsvector('simple', immutable_unaccent(content))) STORED;
CREATE INDEX article_chunks_tsv_idx ON article_chunks USING gin (tsv);
DROP INDEX IF EXISTS article_chunks_fts_idx;

-- Dung lượng thực tế đã lưu của bài (bài + đoạn + vector), worker cập nhật sau khi index.
ALTER TABLE articles ADD COLUMN stored_bytes BIGINT;
CREATE INDEX articles_source_idx ON articles (source_id) WHERE status <> 'deleted';
UPDATE articles a SET stored_bytes = pg_column_size(a.*) + COALESCE((SELECT sum(pg_column_size(c.*)) FROM article_chunks c WHERE c.article_id = a.id), 0);

-- Giới hạn theo chatbot: dung lượng, số tin nhắn mỗi ngày, số token mỗi tháng. NULL = không giới hạn.
ALTER TABLE collections
  ADD COLUMN storage_limit_bytes BIGINT,
  ADD COLUMN daily_message_limit INT,
  ADD COLUMN monthly_token_limit BIGINT;

-- Phản hồi của người dùng cho từng câu trả lời: 1 hữu ích, -1 không hữu ích.
ALTER TABLE chat_messages ADD COLUMN feedback SMALLINT;

-- Mỗi lần Dify truy xuất kiến thức: dùng để tìm câu hỏi chatbot không trả lời được.
CREATE TABLE retrieval_logs (
  id BIGSERIAL PRIMARY KEY,
  collection_slug VARCHAR(100) NOT NULL,
  query TEXT NOT NULL,
  hits INT NOT NULL,
  top_similarity REAL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX retrieval_logs_slug_idx ON retrieval_logs (collection_slug, created_at DESC);
