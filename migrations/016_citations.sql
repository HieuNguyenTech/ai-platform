-- Dẫn chứng (bài/URL đã dùng) cho từng câu trả lời của chatbot.
ALTER TABLE chat_messages ADD COLUMN IF NOT EXISTS citations JSONB;
