-- Khách hàng có thể là doanh nghiệp hoặc cá nhân.
ALTER TABLE tenants ADD COLUMN kind VARCHAR(12) NOT NULL DEFAULT 'company' CHECK (kind IN ('company','individual'));
