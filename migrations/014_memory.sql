-- Memory: mỗi chatbot khai báo các "danh mục" cần nhớ; mỗi người dùng có một tài liệu nhỏ điền theo các danh mục đó.

ALTER TABLE collections
  ADD COLUMN memory_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN memory_rules TEXT;                    -- quy tắc bổ sung: những gì không bao giờ được ghi nhớ

CREATE TABLE memory_fields (
  id UUID PRIMARY KEY,
  collection_slug VARCHAR(100) NOT NULL,
  key VARCHAR(40) NOT NULL,                        -- tên máy đọc (snake_case), khóa trong tài liệu
  label VARCHAR(60) NOT NULL,                      -- tên hiển thị, vd "Khu vực"
  description VARCHAR(200) NOT NULL DEFAULT '',    -- gợi ý cho model: ghi gì vào mục này
  position INT NOT NULL DEFAULT 0,
  UNIQUE (collection_slug, key)
);

CREATE TABLE memory_docs (
  collection_slug VARCHAR(100) NOT NULL,
  user_ref VARCHAR(200) NOT NULL,                  -- cùng giá trị với chat_conversations.user_ref
  data JSONB NOT NULL DEFAULT '{}',                -- { key: giá trị }
  prev JSONB,                                      -- bản liền trước, để khôi phục khi model ghi sai
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (collection_slug, user_ref)
);
CREATE INDEX memory_docs_updated_idx ON memory_docs (collection_slug, updated_at DESC);
