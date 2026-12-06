import * as fs from 'fs';
import * as path from 'path';
import * as dotenv from 'dotenv';

// File .env nằm ở thư mục gốc của project (dùng chung cho docker-compose, backend, frontend).
// Đường dẫn đúng cho cả src/config (khi dev) lẫn dist/config (sau khi build).
const envPath = path.resolve(__dirname, '../../../.env');

// Chạy trên máy: đọc file .env ở thư mục gốc.
// Chạy trong Docker: không có file này, biến đã được docker-compose truyền vào container.
if (fs.existsSync(envPath)) {
  dotenv.config({ path: envPath });
}

const REQUIRED = [
  'PORT',
  'NODE_ENV',
  'DB_HOST',
  'DB_PORT',
  'DB_USER',
  'DB_PASSWORD',
  'DB_NAME',
  'CORS_ORIGIN',
  'JWT_SECRET',
  'JWT_EXPIRES_IN',
] as const;

const missing = REQUIRED.filter((key) => !process.env[key]);

if (missing.length) {
  console.error('\n[CẤU HÌNH] Không thể khởi động backend: thiếu biến môi trường.');
  console.error(`[CẤU HÌNH] Biến còn thiếu: ${missing.join(', ')}`);
  if (fs.existsSync(envPath)) {
    console.error(
      `[CẤU HÌNH] Đã tìm thấy file .env tại ${envPath} nhưng thiếu các biến trên. So sánh với .env.example để bổ sung.`,
    );
  } else {
    console.error(`[CẤU HÌNH] Không tìm thấy file .env tại ${envPath}`);
    console.error('[CẤU HÌNH] Tạo file .env bằng cách sao chép .env.example ở thư mục gốc: cp .env.example .env');
  }
  console.error('[CẤU HÌNH] Xem thêm: docs/HUONG_DAN_CAI_DAT.md (mục 3)\n');
  process.exit(1);
}

// Kiểm tra giá trị cấu hình JWT (không in giá trị JWT_SECRET ra log).
const JWT_SECRET_MIN_LENGTH = 32;
// Số giây (vd: 3600) hoặc số + đơn vị s/m/h/d (vd: 30m, 8h, 7d) — định dạng mà thư viện jsonwebtoken chấp nhận.
const JWT_EXPIRES_IN_PATTERN = /^\d+[smhd]?$/;

const jwtErrors: string[] = [];
if (process.env.JWT_SECRET!.length < JWT_SECRET_MIN_LENGTH) {
  jwtErrors.push(`JWT_SECRET phải dài ít nhất ${JWT_SECRET_MIN_LENGTH} ký tự.`);
}
if (!JWT_EXPIRES_IN_PATTERN.test(process.env.JWT_EXPIRES_IN!)) {
  jwtErrors.push(
    `JWT_EXPIRES_IN không hợp lệ ("${process.env.JWT_EXPIRES_IN}"). Dùng số giây (vd: 3600) hoặc số + đơn vị s/m/h/d (vd: 30m, 8h, 7d).`,
  );
}
if (jwtErrors.length) {
  console.error('\n[CẤU HÌNH] Không thể khởi động backend: cấu hình JWT không hợp lệ.');
  jwtErrors.forEach((msg) => console.error(`[CẤU HÌNH] ${msg}`));
  console.error('[CẤU HÌNH] Sửa trong file .env ở thư mục gốc. Xem docs/HUONG_DAN_CAI_DAT.md (mục 3.3)\n');
  process.exit(1);
}

export interface AppEnv {
  port: number;
  nodeEnv: string;
  corsOrigin: string;
  jwt: {
    secret: string;
    expiresIn: string | number;
  };
  db: {
    host: string;
    port: number;
    user: string;
    password: string;
    name: string;
  };
}

// Sau bước kiểm tra ở trên, mọi biến bắt buộc đều đã có giá trị.
const e = process.env as Record<(typeof REQUIRED)[number], string>;

export const env: AppEnv = {
  port: Number(e.PORT),
  nodeEnv: e.NODE_ENV,
  corsOrigin: e.CORS_ORIGIN,
  jwt: {
    secret: e.JWT_SECRET,
    expiresIn: /^\d+$/.test(e.JWT_EXPIRES_IN) ? Number(e.JWT_EXPIRES_IN) : e.JWT_EXPIRES_IN,
  },
  db: {
    host: e.DB_HOST,
    port: Number(e.DB_PORT),
    user: e.DB_USER,
    password: e.DB_PASSWORD,
    name: e.DB_NAME,
  },
};
