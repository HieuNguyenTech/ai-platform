-- Mỗi chatbot một kho: collection là bộ luật lọc trên dữ liệu chung.
-- rules: { "languages": [], "categories": [], "sourceTypes": [], "sourceIds": [], "tags": [] }
-- Trường nào bỏ trống = không lọc theo trường đó. Trong cùng một trường là OR, giữa các trường là AND.
CREATE TABLE collections (
    id          BIGSERIAL PRIMARY KEY,
    slug        VARCHAR(100) UNIQUE NOT NULL,  -- chính là "Knowledge ID" nhập trong Dify
    name        VARCHAR(255) NOT NULL,
    rules       JSONB NOT NULL DEFAULT '{}',
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX articles_category_idx ON articles (category);
CREATE INDEX articles_language_idx ON articles (language);
CREATE INDEX articles_tags_idx ON articles USING gin ((metadata -> 'tags'));
