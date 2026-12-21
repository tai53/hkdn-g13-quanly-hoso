import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../../database/database.service';
import { JwtPayload } from './auth.types';

/**
 * Thu hồi token đăng nhập (G13-078).
 * Lưu jti của token đã đăng xuất vào bảng revoked_tokens; các phiên khác của cùng tài khoản không bị ảnh hưởng.
 */
@Injectable()
export class TokenRevocationService {
  constructor(private readonly db: DatabaseService) {}

  /**
   * Thu hồi một token; gọi lại với cùng token không báo lỗi.
   * Đồng thời xóa các dòng có token đã hết hạn (JwtAuthGuard vốn từ chối vì quá hạn).
   * Chừa 1 ngày phòng khi đồng hồ của backend và database lệch nhau.
   */
  async revoke(token: JwtPayload): Promise<void> {
    await this.db.queryNamed(
      `WITH expired AS (
         DELETE FROM revoked_tokens WHERE expires_at < NOW() - INTERVAL '1 day'
       )
       INSERT INTO revoked_tokens (jti, user_id, expires_at)
       VALUES (:jti::uuid, :user_id::uuid, to_timestamp(:exp::double precision))
       ON CONFLICT (jti) DO NOTHING`,
      { jti: token.jti, user_id: token.sub, exp: token.exp },
    );
  }

  async isRevoked(jti: string): Promise<boolean> {
    const rows = await this.db.queryNamed('SELECT 1 FROM revoked_tokens WHERE jti = :jti::uuid', { jti });
    return rows.length > 0;
  }
}
