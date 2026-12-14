-- Evaluation: bộ câu hỏi kiểm thử cho từng chatbot, các lần chạy và kết quả chấm điểm.

CREATE TABLE eval_cases (
  id UUID PRIMARY KEY,
  collection_slug VARCHAR(100) NOT NULL,
  question TEXT NOT NULL,
  expected_answer TEXT,                          -- đáp án tham chiếu: chấm độ giống ngữ nghĩa
  must_include TEXT[] NOT NULL DEFAULT '{}',     -- cụm từ câu trả lời bắt buộc có (không phân biệt hoa thường, dấu)
  must_not_include TEXT[] NOT NULL DEFAULT '{}', -- cụm từ không được xuất hiện
  enabled BOOLEAN NOT NULL DEFAULT TRUE,
  training_item_id UUID REFERENCES training_items(id) ON DELETE SET NULL, -- case sinh ra từ mục huấn luyện nào
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX eval_cases_slug_idx ON eval_cases (collection_slug, created_at DESC);

CREATE TABLE eval_runs (
  id UUID PRIMARY KEY,
  collection_slug VARCHAR(100) NOT NULL,
  label TEXT,
  status VARCHAR(20) NOT NULL DEFAULT 'running',  -- running | done | failed
  total INT NOT NULL DEFAULT 0,
  completed INT NOT NULL DEFAULT 0,
  passed INT NOT NULL DEFAULT 0,
  avg_similarity REAL,
  avg_latency_ms INT,
  total_tokens BIGINT NOT NULL DEFAULT 0,
  system_prompt TEXT,                             -- prompt của bot lúc chạy, để so sánh giữa các phiên bản
  error_message TEXT,
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  finished_at TIMESTAMPTZ
);
CREATE INDEX eval_runs_slug_idx ON eval_runs (collection_slug, started_at DESC);

CREATE TABLE eval_results (
  run_id UUID NOT NULL REFERENCES eval_runs(id) ON DELETE CASCADE,
  case_id UUID NOT NULL,                          -- không FK: xóa case không làm mất lịch sử
  question TEXT NOT NULL,
  answer TEXT NOT NULL DEFAULT '',
  error_message TEXT,
  retrieval_hits INT,
  retrieval_top_similarity REAL,
  answer_similarity REAL,
  missing TEXT[] NOT NULL DEFAULT '{}',           -- cụm bắt buộc mà câu trả lời thiếu
  forbidden TEXT[] NOT NULL DEFAULT '{}',         -- cụm bị cấm mà câu trả lời có
  passed BOOLEAN NOT NULL,
  fail_reasons TEXT[] NOT NULL DEFAULT '{}',      -- error | missing_phrase | forbidden_phrase | low_similarity | ungrounded
  latency_ms INT,
  total_tokens INT,
  PRIMARY KEY (run_id, case_id)
);
