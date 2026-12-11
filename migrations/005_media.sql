-- Thư viện file tải lên (ảnh đại diện bot, ...). File nằm trên đĩa tại MEDIA_ROOT, bảng giữ thông tin.
CREATE TABLE media (
  id UUID PRIMARY KEY,
  original_name TEXT NOT NULL,
  stored_name TEXT NOT NULL,
  mime_type VARCHAR(100) NOT NULL,
  size INT NOT NULL,
  folder TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX media_created_idx ON media (created_at DESC);
