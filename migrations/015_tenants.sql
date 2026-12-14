-- Tenant: mỗi doanh nghiệp một vùng dữ liệu riêng. tenant_id NULL = dữ liệu/tài khoản của nền tảng (quản trị toàn hệ thống).
-- Các bảng khác (chat, training, evaluation, memory, ...) đi theo collection_slug nên thuộc về doanh nghiệp sở hữu collection đó.

CREATE TABLE tenants (
  id UUID PRIMARY KEY,
  slug VARCHAR(50) UNIQUE NOT NULL,
  name VARCHAR(120) NOT NULL,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE users       ADD COLUMN tenant_id UUID REFERENCES tenants(id) ON DELETE RESTRICT;
ALTER TABLE sources     ADD COLUMN tenant_id UUID REFERENCES tenants(id) ON DELETE RESTRICT;
ALTER TABLE collections ADD COLUMN tenant_id UUID REFERENCES tenants(id) ON DELETE RESTRICT;
ALTER TABLE media       ADD COLUMN tenant_id UUID REFERENCES tenants(id) ON DELETE RESTRICT;

-- Nhật ký thao tác gắn với doanh nghiệp của người thực hiện để admin từng công ty xem được nhật ký của chính họ.
ALTER TABLE audit_logs ADD COLUMN tenant_id UUID;
CREATE INDEX audit_logs_tenant_idx ON audit_logs (tenant_id, created_at DESC);

CREATE INDEX users_tenant_idx ON users (tenant_id);
CREATE INDEX sources_tenant_idx ON sources (tenant_id);
CREATE INDEX collections_tenant_idx ON collections (tenant_id);
CREATE INDEX media_tenant_idx ON media (tenant_id);
