-- Câu hỏi gợi ý gắn với bài (và đoạn, theo mã băm vì id đoạn đổi mỗi lần xử lý lại).
CREATE TABLE IF NOT EXISTS suggested_questions (
  id           BIGSERIAL PRIMARY KEY,
  article_id   BIGINT NOT NULL REFERENCES articles(id) ON DELETE CASCADE,
  chunk_hash   VARCHAR(64),
  question     TEXT NOT NULL,
  answer_quote TEXT,
  origin       TEXT NOT NULL DEFAULT 'auto',    -- auto | manual
  status       TEXT NOT NULL DEFAULT 'active',  -- active | hidden
  edited       BOOLEAN NOT NULL DEFAULT FALSE,  -- đã sửa tay: sinh lại không xóa
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS suggested_questions_uniq ON suggested_questions (article_id, lower(question));

-- Hàng đợi riêng để việc sinh câu hỏi không làm chậm việc nạp tài liệu.
CREATE TABLE IF NOT EXISTS question_jobs (
  article_id    BIGINT PRIMARY KEY REFERENCES articles(id) ON DELETE CASCADE,
  status        TEXT NOT NULL DEFAULT 'pending', -- pending | processing | failed
  attempts      INTEGER NOT NULL DEFAULT 0,
  error_message TEXT,
  run_after     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  started_at    TIMESTAMPTZ
);

-- Mã băm các đoạn đã sinh câu hỏi (đoạn không đổi thì không gọi model lại) và phiên bản nội dung đã xử lý.
ALTER TABLE articles
  ADD COLUMN IF NOT EXISTS question_chunks TEXT[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS questions_hash VARCHAR(64);
