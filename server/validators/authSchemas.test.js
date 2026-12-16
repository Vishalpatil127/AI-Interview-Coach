import assert from 'node:assert/strict';
import test from 'node:test';
import { RegisterSchema, UpdateProfileSchema } from './authSchemas.js';

test('public registration cannot assign an administrator role', () => {
  const result = RegisterSchema.safeParse({
    name: 'User',
    email: 'user@example.com',
    password: 'Password1',
    role: 'admin',
  });
  assert.equal(result.success, false);
});

test('profile updates reject role and account status changes', () => {
  assert.equal(UpdateProfileSchema.safeParse({ name: 'User', role: 'admin' }).success, false);
  assert.equal(UpdateProfileSchema.safeParse({ status: 'active' }).success, false);
});
