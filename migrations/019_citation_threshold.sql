-- Ngưỡng độ khớp tối thiểu để gắn dòng "Nguồn" vào câu trả lời; NULL = dùng mặc định của hệ thống.
ALTER TABLE collections ADD COLUMN IF NOT EXISTS citation_min_similarity NUMERIC(3,2);
