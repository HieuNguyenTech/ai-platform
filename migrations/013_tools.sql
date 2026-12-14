-- Tool Registry: công cụ (HTTP API) khai báo một lần, gắn cho từng chatbot, mọi lượt gọi đều được ghi lại.

CREATE TABLE tools (
  id UUID PRIMARY KEY,
  name VARCHAR(64) NOT NULL UNIQUE,              -- tên máy đọc (snake_case), Dify dùng làm operationId
  description TEXT NOT NULL,                     -- mô tả cho model biết khi nào nên dùng
  method VARCHAR(8) NOT NULL DEFAULT 'GET',
  url TEXT NOT NULL,                             -- có thể chứa {tham_so} cho tham số kiểu path
  headers_enc TEXT,                              -- JSON header (vd Authorization) mã hóa AES-GCM, không bao giờ trả ra ngoài
  params JSONB NOT NULL DEFAULT '[]',            -- [{name,type,description,required,in}]
  timeout_ms INT NOT NULL DEFAULT 10000,
  enabled BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE tool_bindings (
  tool_id UUID NOT NULL REFERENCES tools(id) ON DELETE CASCADE,
  collection_slug VARCHAR(100) NOT NULL,
  PRIMARY KEY (tool_id, collection_slug)
);
CREATE INDEX tool_bindings_slug_idx ON tool_bindings (collection_slug);

CREATE TABLE tool_calls (
  id UUID PRIMARY KEY,
  tool_id UUID REFERENCES tools(id) ON DELETE SET NULL,
  tool_name VARCHAR(64) NOT NULL,
  collection_slug VARCHAR(100),
  source VARCHAR(10) NOT NULL DEFAULT 'bot',     -- bot (Dify gọi) | test (thử trong trang quản trị)
  input JSONB,
  ok BOOLEAN NOT NULL,
  http_status INT,
  output_preview TEXT,
  error_message TEXT,
  latency_ms INT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX tool_calls_created_idx ON tool_calls (created_at DESC);
CREATE INDEX tool_calls_tool_idx ON tool_calls (tool_id, created_at DESC);
