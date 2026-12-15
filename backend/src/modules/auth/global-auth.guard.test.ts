import 'reflect-metadata';
import * as assert from 'node:assert/strict';
import { Controller, Get, Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { it } from 'node:test';
import { AppModule } from '../../app.module';
import { Public } from './auth.decorators';

@Controller('__security_test')
class SecurityTestController {
  @Get('protected')
  protectedRoute() {
    return { ok: true };
  }

  @Public()
  @Get('public')
  publicRoute() {
    return { ok: true };
  }
}

@Module({
  imports: [AppModule],
  controllers: [SecurityTestController],
})
class SecurityTestModule {}

it('protects new routes by default and permits public routes', async () => {
  const app = await NestFactory.create(SecurityTestModule, {
    logger: false,
    abortOnError: false,
  });

  try {
    await app.listen(0, '127.0.0.1');

    const base = `${await app.getUrl()}/__security_test`;

    async function status(path: string, token?: string) {
      const response = await fetch(`${base}/${path}`, {
        headers: token
          ? { Authorization: `Bearer ${token}` }
          : {},
      });

      await response.text();
      return response.status;
    }

    assert.equal(await status('protected'), 401);
    assert.equal(await status('protected', 'invalid-token'), 401);
    assert.equal(await status('public'), 200);
    assert.equal(await status('public', 'invalid-token'), 200);
  } finally {
    await app.close();
  }
});
