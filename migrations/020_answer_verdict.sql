-- Kết quả model chấm câu trả lời của bot: answered | deferred (né/chưa có thông tin) | unknown | skipped.
ALTER TABLE chat_messages
  ADD COLUMN IF NOT EXISTS answer_verdict TEXT,
  ADD COLUMN IF NOT EXISTS verdict_reason TEXT,
  ADD COLUMN IF NOT EXISTS judged_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS judge_attempts SMALLINT NOT NULL DEFAULT 0;

-- Chỉ các tin chưa chấm mới cần quét bù.
CREATE INDEX IF NOT EXISTS chat_messages_unjudged_idx ON chat_messages (created_at DESC) WHERE judged_at IS NULL AND status = 'done';
