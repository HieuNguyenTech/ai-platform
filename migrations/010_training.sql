-- Hàng đợi "huấn luyện bot": câu hỏi của khách mà bot trả lời chưa tốt, chờ người quản trị bổ sung kiến thức.
-- source: nguồn phát hiện (feedback = bị 👎, unanswered = không tìm thấy nội dung, error = Dify lỗi, manual = nhập tay).
-- resolution: cách đã xử lý (faq = tạo bài hỏi-đáp, article_update = sửa bài có sẵn, ignored = bỏ qua).
CREATE TABLE training_items (
  id UUID PRIMARY KEY,
  collection_slug VARCHAR(100) NOT NULL,
  source VARCHAR(30) NOT NULL,
  query TEXT NOT NULL,
  query_key TEXT NOT NULL,                -- lower(trim(query)) để gộp câu hỏi trùng
  occurrences INT NOT NULL DEFAULT 1,
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  sample_message_id UUID REFERENCES chat_messages(id) ON DELETE SET NULL,
  payload JSONB NOT NULL DEFAULT '{}',    -- dữ liệu riêng của từng nguồn (vd. câu bot đã trả lời, độ giống tốt nhất)
  status VARCHAR(20) NOT NULL DEFAULT 'open',  -- open | resolved | ignored
  resolution VARCHAR(30),
  resolution_ref JSONB,                   -- vd. { sourceId, externalId, jobId } của bài FAQ vừa tạo
  note TEXT,
  resolved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (collection_slug, source, query_key)
);
CREATE INDEX training_items_queue_idx ON training_items (status, collection_slug, occurrences DESC);
