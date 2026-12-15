-- Doanh nghiệp định danh bằng id (đã nằm trong token), bỏ slug; thêm thông tin liên hệ.
ALTER TABLE tenants DROP COLUMN slug;
ALTER TABLE tenants
  ADD COLUMN tax_code     VARCHAR(20),
  ADD COLUMN address      VARCHAR(255),
  ADD COLUMN phone        VARCHAR(30),
  ADD COLUMN email        VARCHAR(120),
  ADD COLUMN website      VARCHAR(200),
  ADD COLUMN contact_name VARCHAR(120),
  ADD COLUMN note         TEXT;
CREATE UNIQUE INDEX tenants_tax_code_key ON tenants (tax_code) WHERE tax_code IS NOT NULL;
