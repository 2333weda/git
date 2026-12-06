const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { createApp } = require('../src/app');
const { ping } = require('../src/db/pool');

let server;
let base;
let dbUp = false;

before(async () => {
  try {
    await ping();
    dbUp = true;
  } catch {
    dbUp = false;
  }
  server = createApp().listen(0);
  await once(server, 'listening');
  base = `http://127.0.0.1:${server.address().port}`;
});

after(() => server.close());

test('GET /healthz 返回 ok', async () => {
  const res = await fetch(`${base}/healthz`);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.data.status, 'ok');
  assert.ok(res.headers.get('x-request-id'));
});

test('未知路由返回 404 与统一错误结构', async () => {
  const res = await fetch(`${base}/api/v1/nope`);
  assert.equal(res.status, 404);
  const body = await res.json();
  assert.equal(body.error.code, 'NOT_FOUND');
  assert.ok(body.request_id);
});

test('未带 token 访问 /api/v1/me 返回 401', async () => {
  const res = await fetch(`${base}/api/v1/me`);
  assert.equal(res.status, 401);
  const body = await res.json();
  assert.equal(body.error.code, 'UNAUTHENTICATED');
});

test('开发 token 可换取 /me，且注入数据范围', async (t) => {
  if (!dbUp) return t.skip('数据库不可用');
  const tokenRes = await fetch(`${base}/api/v1/auth/dev/token`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ id: 3, role: 'MANAGER', name: '测试管理员' }),
  });
  assert.equal(tokenRes.status, 200);
  const { data } = await tokenRes.json();
  assert.ok(data.access_token);

  const meRes = await fetch(`${base}/api/v1/me`, {
    headers: { Authorization: `Bearer ${data.access_token}` },
  });
  assert.equal(meRes.status, 200);
  const me = await meRes.json();
  assert.equal(me.data.role, 'MANAGER');
  assert.equal(me.data.data_scope, 'RESOURCE');
});

test('非法 token 返回 401', async () => {
  const res = await fetch(`${base}/api/v1/me`, {
    headers: { Authorization: 'Bearer not-a-token' },
  });
  assert.equal(res.status, 401);
});
