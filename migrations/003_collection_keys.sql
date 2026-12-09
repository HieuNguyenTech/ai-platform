-- Mỗi collection có khóa riêng (chỉ lưu hash SHA-256); chatbot A không đọc được kho của chatbot B.
ALTER TABLE collections ADD COLUMN api_key_hash VARCHAR(64);
