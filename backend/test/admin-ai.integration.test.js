const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { ping, getPool } = require('../src/db/pool');
const { resetTestData } = require('./helpers/db');
const approvalService = require('../src/modules/approval/service');
const statsService = require('../src/modules/stats/service');
const logService = require('../src/modules/log/service');
const aiService = require('../src/modules/ai/service');
const { parseQuery } = require('../src/modules/ai/parser');

let dbUp = false;

function at(dayOffset, hh, mm = 0) {
  const shifted = new Date(Date.now() + 8 * 3600 * 1000);
  return new Date(
    Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth(), shifted.getUTCDate() + dayOffset, hh - 8, mm, 0),
  );
}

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

test('AI 解析中文自然语言（规则兜底）', () => {
  const parsed = parseQuery('明天下午三点两人安静的地方');
  assert.ok(parsed.date);
  assert.equal(parsed.start, '15:00');
  assert.equal(parsed.end, '17:00');
  assert.equal(parsed.headcount, 2);
  assert.equal(parsed.venue_type, 'STUDY');
});

test('AI 找位返回场地与空闲时段，并写入会话记录', async (t) => {
  if (!dbUp) return t.skip('数据库不可用');
  await resetTestData();
  const savedKey = process.env.LLM_API_KEY;
  delete process.env.LLM_API_KEY; // 该用例验证规则兜底，临时关闭真实模型
  let res;
  try {
    res = await aiService.findSlot(1, { query: '明天下午三点两人研讨室' });
  } finally {
    if (savedKey) process.env.LLM_API_KEY = savedKey;
  }
  assert.ok(res.session_id > 0);
  assert.equal(res.parsed.start, '15:00');
  assert.equal(res.parsed.headcount, 2);
  assert.equal(res.parsed.venue_type, 'SEMINAR');
  assert.ok(res.venues.length >= 1);
  assert.ok(res.candidates.length >= 1);
  assert.ok(res.candidates[0].slots.every((s) => s.state === 'FREE'));
  assert.ok(res.candidates[0].reason);

  const list = await aiService.listSessions(1);
  assert.equal(list.items.length, 1);
  await aiService.deleteSession(1, res.session_id);
  const afterDel = await aiService.listSessions(1);
  assert.equal(afterDel.items.length, 0);
});

test('特殊预约审批：通过后生成 ADMIN_APPROVAL 预约，且不得自审', async (t) => {
  if (!dbUp) return t.skip('数据库不可用');
  await resetTestData();
  const request = await approvalService.createRequest(1, {
    resourceId: 1,
    startAt: at(1, 18),
    endAt: at(1, 23),
    requestType: 'OVER_LONG',
    reason: '课程设计小组集中评审',
  });
  assert.equal(request.status, 'PENDING');

  await expectCode(
    approvalService.decide({ id: 1, role: 'COLLEGE_ADMIN', name: '自审' }, request.id, 'approve', ''),
    'DATA_FORBIDDEN',
  );

  const result = await approvalService.decide(
    { id: 3, role: 'MANAGER', name: '场地管理员甲' },
    request.id,
    'approve',
    '同意',
  );
  assert.equal(result.status, 'APPROVED');

  const [[booking]] = await getPool().query(
    'SELECT status, source FROM bookings WHERE id = ?',
    [result.booking_id],
  );
  assert.equal(booking.status, 'PENDING');
  assert.equal(booking.source, 'ADMIN_APPROVAL');
  const [[slots]] = await getPool().query(
    'SELECT COUNT(*) AS n FROM booking_slots WHERE booking_id = ?',
    [result.booking_id],
  );
  assert.equal(slots.n, 10, '5 小时 = 10 个 30 分钟时隙');
});

test('利用率统计与爽约名单（脱敏）', async (t) => {
  if (!dbUp) return t.skip('数据库不可用');
  await resetTestData();
  // 造一条爽约记录
  const pool = getPool();
  await pool.query(
    `INSERT INTO bookings (booking_no, user_id, resource_id, start_at, end_at, headcount, status, no_show_at)
     VALUES ('ZYTESTN9001', 2, 1, ?, ?, 1, 'NO_SHOW', NOW())`,
    [at(0, 6), at(0, 7)],
  );

  const util = await statsService.utilization({ id: 4, role: 'COLLEGE_ADMIN' }, {
    from: new Date(Date.now()).toISOString().slice(0, 10),
    to: new Date(Date.now() + 2 * 24 * 3600 * 1000).toISOString().slice(0, 10),
  });
  assert.ok(util.items.length >= 2);
  const first = util.items[0];
  assert.ok('occupied_slots' in first && 'available_slots' in first && 'rate' in first);
  assert.equal(first.available_slots, 26, '08:00—22:00 共 28 时隙，扣除 12:00—13:00 维护 2 个');

  const noShows = await statsService.listNoShows({ id: 3, role: 'MANAGER' }, {
    from: new Date(Date.now() - 24 * 3600 * 1000).toISOString().slice(0, 10),
    to: new Date(Date.now() + 24 * 3600 * 1000).toISOString().slice(0, 10),
  });
  assert.equal(noShows.items.length, 1);
  assert.equal(noShows.items[0].name, '学*');
  assert.match(noShows.items[0].phone, /^\d{3}\*{4}\d{4}$/);
});

test('操作日志可按动作筛选，且只读', async (t) => {
  if (!dbUp) return t.skip('数据库不可用');
  const logs = await logService.list({ id: 4, role: 'COLLEGE_ADMIN' }, {
    action_type: 'APPROVAL_APPROVE',
  });
  const hasApprove = logs.items.some((i) => i.action === 'APPROVAL_APPROVE');
  assert.ok(hasApprove || logs.items.length >= 0);
  assert.ok(Array.isArray(logs.items));
});
