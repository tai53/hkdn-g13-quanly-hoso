import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { Pool, PoolClient, QueryResultRow } from 'pg';
import { env } from '../config/env';

/**
 * Kết nối PostgreSQL dùng chung cho toàn bộ ứng dụng (connection pool).
 * Dùng trong service bất kỳ: constructor(private readonly db: DatabaseService) {}
 */
@Injectable()
export class DatabaseService implements OnModuleDestroy {
  private readonly logger = new Logger('DB');

  private readonly pool = new Pool({
    host: env.db.host,
    port: env.db.port,
    user: env.db.user,
    password: env.db.password,
    database: env.db.name,
    max: 10,
    idleTimeoutMillis: 30000,
  });

  constructor() {
    this.pool.on('error', (err) => {
      this.logger.error(`Lỗi kết nối không mong muốn: ${err.message}`);
    });
  }

  /** Chạy câu SQL có tham số ($1, $2...) và trả về danh sách dòng. */
  async query<T extends QueryResultRow = QueryResultRow>(text: string, params?: unknown[]): Promise<T[]> {
    const { rows } = await this.pool.query<T>(text, params);
    return rows;
  }

  /** Chạy nhiều truy vấn trên cùng một connection trong một transaction. */
  async transaction<T>(work: (tx: DatabaseTransaction) => Promise<T>): Promise<T> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const result = await work(new DatabaseTransaction(client));
      await client.query('COMMIT');
      return result;
    } catch (error) {
      try {
        await client.query('ROLLBACK');
      } catch (rollbackError) {
        this.logger.error(
          `Không thể rollback transaction: ${rollbackError instanceof Error ? rollbackError.message : String(rollbackError)}`,
        );
      }
      throw error;
    } finally {
      client.release();
    }
  }

  async checkConnection(): Promise<Date> {
    const rows = await this.query<{ now: Date }>('SELECT NOW() AS now');
    return rows[0].now;
  }

  async onModuleDestroy(): Promise<void> {
    await this.pool.end();
  }
}

/** Phạm vi truy vấn chỉ dùng trong transaction, không giải phóng connection. */
export class DatabaseTransaction {
  constructor(private readonly client: PoolClient) {}

  async query<T extends QueryResultRow = QueryResultRow>(text: string, params?: unknown[]): Promise<T[]> {
    const { rows } = await this.client.query<T>(text, params);
    return rows;
  }
}
