import * as assert from 'node:assert/strict';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { describe, it } from 'node:test';
import { UpdateUserDto } from './update-user.dto';

const errorsOf = async (payload: Record<string, unknown>): Promise<string[]> => {
  const dto = plainToInstance(UpdateUserDto, payload);
  const errors = await validate(dto, { whitelist: true, forbidUnknownValues: true });
  return errors.map((error) => error.property);
};

describe('UpdateUserDto (validation)', () => {
  // #27: PATCH /api/users/:id returned HTTP 500 when username or full_name was
  // null, because null passed validation and the service then called trim().
  it('rejects a null username instead of letting it through', async () => {
    assert.deepEqual(await errorsOf({ username: null }), ['username']);
  });

  it('rejects a null full_name instead of letting it through', async () => {
    assert.deepEqual(await errorsOf({ full_name: null }), ['full_name']);
  });

  it('rejects null for every field it accepts', async () => {
    const properties = await errorsOf({
      username: null,
      full_name: null,
      password: null,
      role_id: null,
      is_active: null,
    });
    assert.deepEqual(properties.sort(), ['full_name', 'is_active', 'password', 'role_id', 'username']);
  });

  it('still accepts an omitted field', async () => {
    assert.deepEqual(await errorsOf({}), []);
    assert.deepEqual(await errorsOf({ full_name: 'Trần Thị Bình' }), []);
    assert.deepEqual(
      await errorsOf({ username: 'tiepnhan02', password: 'NewPass@123', is_active: true }),
      [],
    );
  });

  it('still rejects an empty string and a blank string', async () => {
    assert.deepEqual(await errorsOf({ username: '' }), ['username']);
    assert.deepEqual(await errorsOf({ full_name: '   ' }), ['full_name']);
  });
});
