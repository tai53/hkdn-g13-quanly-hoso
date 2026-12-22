import { Request } from 'express';
import { CurrentUserContext } from '../../common/types/current-user-context.interface';

/**
 * Nội dung token đăng nhập (JWT payload).
 * - sub: id tài khoản (UUID) — Guard dùng để tải lại tài khoản, trạng thái và quyền mới nhất từ DB.
 * - username: chỉ để tiện đọc/ghi log, Guard không tin giá trị này.
 * - jti: mã riêng (UUID) của từng token — dùng để thu hồi đúng token đó khi đăng xuất.
 * - exp: thời điểm hết hạn (giây), do JwtService tự thêm theo JWT_EXPIRES_IN.
 * Không đưa mật khẩu, password_hash hay danh sách quyền vào token.
 */
export interface JwtPayload {
  sub: string;
  username: string;
  jti: string;
  exp: number;
}

/** Request sau khi đi qua JwtAuthGuard: có thêm người dùng đã xác thực và nội dung token đang dùng. */
export interface AuthenticatedRequest extends Request {
  user?: CurrentUserContext;
  token?: JwtPayload;
}
