import * as bcrypt from 'bcryptjs';

/** Số vòng salt mặc định cho thuật toán bcrypt. */
export const BCRYPT_SALT_ROUNDS = 10;

const MIN_SALT_ROUNDS = 4;
const MAX_SALT_ROUNDS = 31;

/**
 * Băm mật khẩu dạng văn bản thuần bằng bcryptjs.
 */
export async function hashPassword(
  plainPassword: string,
  saltRounds: number = BCRYPT_SALT_ROUNDS,
): Promise<string> {
  if (typeof plainPassword !== 'string' || plainPassword.length === 0) {
    throw new Error('Mật khẩu không được để trống');
  }
  if (!Number.isInteger(saltRounds) || saltRounds < MIN_SALT_ROUNDS || saltRounds > MAX_SALT_ROUNDS) {
    throw new Error(`Số vòng salt phải là số nguyên từ ${MIN_SALT_ROUNDS} đến ${MAX_SALT_ROUNDS}`);
  }
  return bcrypt.hash(plainPassword, saltRounds);
}

/**
 * Kiểm tra mật khẩu nhập vào có khớp với chuỗi bcrypt hash đã lưu hay không.
 */
export async function verifyPassword(
  plainPassword: string,
  passwordHash: string,
): Promise<boolean> {
  if (
    typeof plainPassword !== 'string' ||
    plainPassword.length === 0 ||
    typeof passwordHash !== 'string' ||
    passwordHash.length === 0
  ) {
    return false;
  }
  return bcrypt.compare(plainPassword, passwordHash);
}
