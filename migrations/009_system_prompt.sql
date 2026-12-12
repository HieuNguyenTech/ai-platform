-- Prompt hệ thống của chatbot, soạn trên platform và gửi sang Dify mỗi lượt chat (biến system_prompt).
ALTER TABLE collections ADD COLUMN system_prompt TEXT;
