ALTER TABLE chat_conversations
  ADD COLUMN IF NOT EXISTS previous_conversation_id UUID REFERENCES chat_conversations(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS closed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS closed_by UUID REFERENCES users(id) ON DELETE SET NULL;

ALTER TABLE chat_messages
  ADD COLUMN IF NOT EXISTS channel VARCHAR(20),
  ADD COLUMN IF NOT EXISTS external_id VARCHAR(255);

CREATE INDEX IF NOT EXISTS chat_conversations_active_identity_idx
  ON chat_conversations(collection_slug, channel, user_ref, updated_at DESC)
  WHERE status <> 'closed';

CREATE UNIQUE INDEX IF NOT EXISTS chat_messages_external_unique
  ON chat_messages(channel, external_id)
  WHERE external_id IS NOT NULL;
