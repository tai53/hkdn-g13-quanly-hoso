import { Request } from 'express';
import { CurrentUserContext } from '../../common/types/current-user-context.interface';

/**
 * Nội dung token đăng nhập (JWT payload).
 * - sub: id tài khoản (UUID) — Guard dùng để tải lại tài khoản, trạng thái và quyền mới nhất từ DB.
 * - username: chỉ để tiện đọc/ghi log, Guard không tin giá trị này.
 * Không đưa mật khẩu, password_hash hay danh sách quyền vào token.
 */
export interface JwtPayload {
  sub: string;
  username: string;
}

/** Request sau khi đi qua JwtAuthGuard: có thêm thông tin người dùng đã xác thực. */
export interface AuthenticatedRequest extends Request {
  user?: CurrentUserContext;
}
