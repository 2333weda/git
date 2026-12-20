const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { ping, getPool } = require('../src/db/pool');
const { resetTestData } = require('./helpers/db');
const authService = require('../src/modules/auth/service');

let dbUp = false;

before(async () => {
  try {
    await ping();
    dbUp = true;
    await resetTestData();
  } catch {
    dbUp = false;
  }
});

after(async () => {
  if (dbUp) await resetTestData();
});

async function expectCode(promise, code) {
  try {
    await promise;
    assert.fail(`期望 ${code}，实际成功`);
  } catch (err) {
    assert.equal(err.code, code, `期望 ${code}，实际 ${err.code}: ${err.message}`);
  }
}

test('管理端账密登录成功（M-03 种子账号）', async (t) => {
  if (!dbUp) return t.skip('数据库不可用');
  const res = await authService.adminLogin('M0001', 'zhiyue123');
  assert.ok(res.access_token);
  assert.equal(res.user.role, 'MANAGER');
  assert.equal(res.user.phone_masked, '139****1111');
  assert.equal(res.user.password_hash, undefined);
});

test('密码错误返回 UNAUTHENTICATED', async (t) => {
  if (!dbUp) return t.skip('数据库不可用');
  await expectCode(authService.adminLogin('M0001', 'wrong-password'), 'UNAUTHENTICATED');
});

test('学生账号不能登录管理端', async (t) => {
  if (!dbUp) return t.skip('数据库不可用');
  // 学生账号没有密码时返回 UNAUTHENTICATED；设置了演示密码后返回 ROLE_FORBIDDEN。两种都必须拒绝登录。
  try {
    await authService.adminLogin('S0001', 'zhiyue123');
    assert.fail('学生账号不应能登录管理端');
  } catch (err) {
    assert.ok(['UNAUTHENTICATED', 'ROLE_FORBIDDEN'].includes(err.code), `意外错误码 ${err.code}`);
  }
});

test('小程序开发兜底登录 dev:1，并能读取 /me 资料', async (t) => {
  if (!dbUp) return t.skip('数据库不可用');
  const res = await authService.wxLogin('dev:1');
  assert.equal(res.user.role, 'STUDENT');
  const me = await authService.me(1);
  assert.equal(me.credit_score, 100);
  assert.equal(me.suspended_until, null);
  assert.equal(me.phone_masked, '138****1111');
});

test('未配置微信 AppID 时真实 code 返回未实现', async (t) => {
  if (!dbUp) return t.skip('数据库不可用');
  await expectCode(authService.wxLogin('real-code-without-appid'), 'NOT_IMPLEMENTED');
});

test('封禁账号无法登录', async (t) => {
  if (!dbUp) return t.skip('数据库不可用');
  await getPool().query("UPDATE users SET status = 'DISABLED' WHERE id = 2");
  await expectCode(authService.wxLogin('dev:2'), 'TOKEN_DISABLED');
  await getPool().query("UPDATE users SET status = 'ACTIVE' WHERE id = 2");
});
