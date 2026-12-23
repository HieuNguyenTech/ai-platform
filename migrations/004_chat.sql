-- Chat qua platform: mỗi collection (chatbot) gắn với một app Dify, có khóa công khai cho widget.
ALTER TABLE collections
  ADD COLUMN chat_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  -- Khóa app Dify, mã hóa AES-256-GCM bằng ENCRYPTION_KEY (không bao giờ trả ra ngoài)
  ADD COLUMN dify_app_key_enc TEXT,
  -- Khóa công khai cho widget nhúng (widget_...), chỉ dùng được từ allowed_origins
  ADD COLUMN public_key VARCHAR(80) UNIQUE,
  ADD COLUMN allowed_origins TEXT[] NOT NULL DEFAULT '{}',
  ADD COLUMN widget JSONB NOT NULL DEFAULT '{}';

CREATE TABLE chat_conversations (
  id UUID PRIMARY KEY,
  collection_slug VARCHAR(100) NOT NULL,
  dify_conversation_id VARCHAR(100),
  user_ref VARCHAR(200),
  channel VARCHAR(20) NOT NULL,          -- widget | api
  origin TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX chat_conversations_slug_idx ON chat_conversations (collection_slug, updated_at DESC);

CREATE TABLE chat_messages (
  id UUID PRIMARY KEY,
  conversation_id UUID NOT NULL REFERENCES chat_conversations(id) ON DELETE CASCADE,
  collection_slug VARCHAR(100) NOT NULL,
  query TEXT NOT NULL,
  answer TEXT NOT NULL DEFAULT '',
  status VARCHAR(20) NOT NULL DEFAULT 'pending', -- pending | done | error
  error_message TEXT,
  prompt_tokens INT,
  completion_tokens INT,
  total_tokens INT,
  latency_ms INT,
  ip VARCHAR(64),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX chat_messages_slug_idx ON chat_messages (collection_slug, created_at DESC);
CREATE INDEX chat_messages_conv_idx ON chat_messages (conversation_id, created_at);
