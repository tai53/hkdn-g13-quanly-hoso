-- G13-078: danh sách token đã thu hồi khi đăng xuất.
-- Chỉ lưu mã định danh (jti) của token, không lưu token. JwtAuthGuard từ chối mọi token có jti trong bảng này.
-- Script chạy lại nhiều lần được và không xóa dữ liệu: database đã có sẵn cần chạy bổ sung file này một lần.
CREATE TABLE IF NOT EXISTS revoked_tokens (
    jti UUID PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at TIMESTAMPTZ NOT NULL,
    revoked_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Phục vụ dọn các dòng đã quá hạn token.
CREATE INDEX IF NOT EXISTS idx_revoked_tokens_expires_at ON revoked_tokens (expires_at);
