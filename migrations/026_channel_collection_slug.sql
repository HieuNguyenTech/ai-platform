-- Bổ sung an toàn cho các database đã chạy 025 trước khi collection_slug được thêm vào file đó.
ALTER TABLE channel_connections
  ADD COLUMN IF NOT EXISTS collection_slug VARCHAR(100)
  REFERENCES collections(slug) ON DELETE SET NULL;
