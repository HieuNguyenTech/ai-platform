CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE sources (
    id             BIGSERIAL PRIMARY KEY,
    source_id      VARCHAR(100) UNIQUE NOT NULL,
    name           VARCHAR(255) NOT NULL,
    -- Khóa dùng chung để ký HMAC. Cần giá trị gốc để verify nên không thể chỉ lưu hash.
    -- Production: mã hóa cột này hoặc lấy từ Secret Manager.
    secret         TEXT NOT NULL,
    status         VARCHAR(30) NOT NULL DEFAULT 'active',
    allowed_types  JSONB NOT NULL DEFAULT '[]',
    created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE articles (
    id                 BIGSERIAL PRIMARY KEY,

    source_id          VARCHAR(100) NOT NULL,
    source_type        VARCHAR(100) NOT NULL,
    external_id        VARCHAR(255) NOT NULL,
    language           VARCHAR(10)  NOT NULL DEFAULT 'vi',

    title              TEXT NOT NULL,
    content            TEXT NOT NULL,
    summary            TEXT,
    author             TEXT,
    category           VARCHAR(255),

    visibility         VARCHAR(50) NOT NULL DEFAULT 'public',
    metadata           JSONB NOT NULL DEFAULT '{}',

    source_version     BIGINT NOT NULL,
    content_hash       VARCHAR(64) NOT NULL,
    indexed_hash       VARCHAR(64),
    pipeline_version   INTEGER NOT NULL DEFAULT 0,

    status             VARCHAR(30) NOT NULL DEFAULT 'pending', -- pending / indexed / failed / deleted
    deleted_at         TIMESTAMPTZ,

    published_at       TIMESTAMPTZ,
    source_updated_at  TIMESTAMPTZ,
    created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    UNIQUE (source_id, source_type, external_id, language)
);

CREATE INDEX articles_status_idx ON articles (status);
CREATE INDEX articles_latest_idx ON articles (published_at DESC NULLS LAST) WHERE status = 'indexed';

CREATE TABLE article_chunks (
    id           BIGSERIAL PRIMARY KEY,
    article_id   BIGINT NOT NULL REFERENCES articles(id) ON DELETE CASCADE,
    chunk_index  INTEGER NOT NULL,
    heading      TEXT,
    content      TEXT NOT NULL,
    embedding    VECTOR(${EMBEDDING_DIM}) NOT NULL,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (article_id, chunk_index)
);

CREATE INDEX article_chunks_embedding_idx ON article_chunks USING hnsw (embedding vector_cosine_ops);
CREATE INDEX article_chunks_fts_idx ON article_chunks USING gin (to_tsvector('simple', content));

-- Đóng vai trò queue bền vững (outbox): worker lấy job bằng FOR UPDATE SKIP LOCKED.
CREATE TABLE ingestion_jobs (
    id              UUID PRIMARY KEY,
    article_id      BIGINT NOT NULL REFERENCES articles(id) ON DELETE CASCADE,
    source_id       VARCHAR(100) NOT NULL,
    external_id     VARCHAR(255) NOT NULL,
    operation       VARCHAR(30) NOT NULL DEFAULT 'upsert', -- upsert / reindex
    source_version  BIGINT NOT NULL,
    status          VARCHAR(30) NOT NULL DEFAULT 'pending', -- pending / processing / done / failed
    attempts        INTEGER NOT NULL DEFAULT 0,
    error_message   TEXT,
    run_after       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    started_at      TIMESTAMPTZ,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    completed_at    TIMESTAMPTZ
);

CREATE INDEX ingestion_jobs_queue_idx ON ingestion_jobs (run_after) WHERE status = 'pending';
CREATE INDEX ingestion_jobs_article_idx ON ingestion_jobs (article_id);
