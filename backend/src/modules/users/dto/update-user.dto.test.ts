import 'reflect-metadata';
import * as assert from 'node:assert/strict';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { describe, it } from 'node:test';
import { UpdateUserDto } from './update-user.dto';

const validateFields = async (payload: Record<string, unknown>): Promise<string[]> => {
  const dto = plainToInstance(UpdateUserDto, payload);
  const errors = await validate(dto, { whitelist: true, forbidUnknownValues: true });
  return errors.map((error) => error.property);
};

describe('UpdateUserDto (validation - BUG-SP06-001)', () => {
  it('từ chối giá trị null ở tất cả các trường thay vì bỏ qua để gây 500', async () => {
    for (const field of ['username', 'full_name', 'password', 'role_id', 'is_active']) {
      assert.deepEqual(await validateFields({ [field]: null }), [field]);
    }
  });

  it('từ chối username hoặc full_name rỗng hoặc chỉ chứa khoảng trắng', async () => {
    assert.deepEqual(await validateFields({ username: '' }), ['username']);
    assert.deepEqual(await validateFields({ username: '   ' }), ['username']);
    assert.deepEqual(await validateFields({ full_name: '' }), ['full_name']);
    assert.deepEqual(await validateFields({ full_name: '   ' }), ['full_name']);
  });

  it('từ chối username hoặc full_name sai kiểu hoặc sai định dạng', async () => {
    assert.deepEqual(await validateFields({ username: 'co khoang trang' }), ['username']);
    assert.deepEqual(await validateFields({ username: 123 }), ['username']);
    assert.deepEqual(await validateFields({ full_name: 123 }), ['full_name']);
  });

  it('cho phép lược bỏ các trường không cập nhật và chấp nhận dữ liệu hợp lệ', async () => {
    assert.deepEqual(await validateFields({}), []);
    assert.deepEqual(await validateFields({ full_name: '  Nguyễn Văn A  ' }), []);
    assert.deepEqual(
      await validateFields({
        username: 'tiepnhan02',
        full_name: 'Trần Thị Bình',
        role_id: '11111111-1111-1111-1111-111111111101',
        is_active: true,
      }),
      [],
    );
  });
});
