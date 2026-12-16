import assert from 'node:assert/strict';
import test from 'node:test';
import requireAdmin from './requireAdmin.js';

function invoke(role) {
  const response = {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };
  let nextCalled = false;
  requireAdmin({ user: role ? { role } : null }, response, () => { nextCalled = true; });
  return { response, nextCalled };
}

test('requireAdmin allows only an authenticated administrator', () => {
  assert.equal(invoke('admin').nextCalled, true);

  const normalUser = invoke('user');
  assert.equal(normalUser.nextCalled, false);
  assert.equal(normalUser.response.statusCode, 403);

  const anonymous = invoke(null);
  assert.equal(anonymous.nextCalled, false);
  assert.equal(anonymous.response.statusCode, 403);
});
