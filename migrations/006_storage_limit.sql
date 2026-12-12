-- Giới hạn dung lượng lưu trữ (byte, tính theo mức chiếm DB thực tế) cho từng nguồn. NULL = không giới hạn.
ALTER TABLE sources ADD COLUMN storage_limit_bytes BIGINT;
