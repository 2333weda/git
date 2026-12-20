const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { ping, getPool } = require('../src/db/pool');
const { resetTestData } = require('./helpers/db');
const bookingService = require('../src/modules/booking/service');
const checkinService = require('../src/modules/checkin/service');
const creditService = require('../src/modules/credit/service');
const appealService = require('../src/modules/appeal/service');
const availabilityService = require('../src/modules/availability/service');
const { issueVenueToken } = require('../src/lib/venue-token');
const { releaseNoShow } = require('../src/jobs/release-no-show');

let dbUp = false;

function at(dayOffset, hh, mm = 0) {
  const shifted = new Date(Date.now() + 8 * 3600 * 1000);
  return new Date(
    Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth(), shifted.getUTCDate() + dayOffset, hh - 8, mm, 0),
  );
}

async function cleanup() {
  await resetTestData();
}

async function expectCode(promise, code) {
  try {
    await promise;
    assert.fail(`期望 ${code}，实际成功`);
  } catch (err) {
    assert.equal(err.code, code, `期望 ${code}，实际 ${err.code}: ${err.message}`);
  }
}

before(async () => {
  try {
    await ping();
    dbUp = true;
    await cleanup();
  } catch {
    dbUp = false;
  }
});

after(async () => {
  if (dbUp) await cleanup();
});

test('扫码签到成功（S-03）', async (t) => {
  if (!dbUp) return t.skip('数据库不可用');
  await resetTestData();
  const booking = await bookingService.createBooking(1, {
    resourceId: 1,
    startAt: at(1, 15),
    endAt: at(1, 16),
    headcount: 1,
  });
  const now = at(1, 14, 50);
  const { venue_token } = issueVenueToken(1, now);
  const res = await checkinService.checkin(1, booking.id, venue_token, { now });
  assert.equal(res.status, 'CHECKED_IN');

  const [[row]] = await getPool().query('SELECT method FROM checkins WHERE booking_id = ?', [booking.id]);
  assert.equal(row.method, 'QR');
});

test('错误签到码与窗口外签到均被拒绝', async (t) => {
  if (!dbUp) return t.skip('数据库不可用');
  await resetTestData();
  const booking = await bookingService.createBooking(2, {
    resourceId: 1,
    startAt: at(1, 18),
    endAt: at(1, 19),
    headcount: 1,
  });
  const now = at(1, 17, 55);
  await expectCode(checkinService.checkin(2, booking.id, 'wrong-token-xxxx', { now }), 'STATE_INVALID');
  const late = at(1, 19, 10);
  const { venue_token } = issueVenueToken(1, late);
  await expectCode(checkinService.checkin(2, booking.id, venue_token, { now: late }), 'STATE_INVALID');
});

test('管理员补录：必须填原因、范围外场地被拒', async (t) => {
  if (!dbUp) return t.skip('数据库不可用');
  await resetTestData();
  const booking = await bookingService.createBooking(1, {
    resourceId: 1,
    startAt: at(2, 9),
    endAt: at(2, 10),
    headcount: 1,
  });
  await expectCode(
    checkinService.adminCheckin({ id: 3, role: 'MANAGER', name: '场地管理员甲' }, booking.id, ''),
    'VALIDATION_ERROR',
  );
  const ok = await checkinService.adminCheckin(
    { id: 3, role: 'MANAGER', name: '场地管理员甲' },
    booking.id,
    '设备故障，人工补录',
    { now: at(2, 9, 5) },
  );
  assert.equal(ok.status, 'CHECKED_IN');

  const venue2 = await bookingService.createBooking(2, {
    resourceId: 2,
    startAt: at(2, 10),
    endAt: at(2, 11),
    headcount: 1,
  });
  await expectCode(
    checkinService.adminCheckin({ id: 3, role: 'MANAGER', name: '场地管理员甲' }, venue2.id, '越界补录', {
      now: at(2, 10, 5),
    }),
    'SCOPE_DENIED',
  );
});

test('爽约后信用分与统计（S-06），申诉通过后回滚', async (t) => {
  if (!dbUp) return t.skip('数据库不可用');
  await resetTestData();
  const pool = getPool();
  const start = at(0, 6);
  const [ins] = await pool.query(
    `INSERT INTO bookings (booking_no, user_id, resource_id, start_at, end_at, headcount, status)
     VALUES ('ZYTESTC0001', 1, 1, ?, ?, 1, 'PENDING')`,
    [start, at(0, 7)],
  );
  const bookingId = ins.insertId;
  await pool.query('INSERT INTO booking_slots (resource_id, slot_start, booking_id) VALUES (1, ?, ?)', [
    start,
    bookingId,
  ]);
  await releaseNoShow({ now: new Date(start.getTime() + 16 * 60000) });

  const credit = await creditService.getCredit(1);
  assert.equal(credit.credit_score, 90);
  assert.equal(credit.no_show_count_90d, 1);
  assert.equal(credit.remaining_before_suspend, 2);

  const appeal = await appealService.createAppeal(1, bookingId, { content: '当天就医，附就诊单' });
  assert.equal(appeal.status, 'PENDING_REVIEW');
  await expectCode(appealService.createAppeal(1, bookingId, { content: '重复提交' }), 'STATE_INVALID');

  const decide = await appealService.decide(
    { id: 4, role: 'COLLEGE_ADMIN', name: '学院管理员甲' },
    appeal.id,
    'approve',
    '材料有效',
  );
  assert.equal(decide.status, 'ACCEPTED');

  const after = await creditService.getCredit(1);
  assert.equal(after.credit_score, 100);
  assert.equal(after.no_show_count_90d, 0);
  const [[b]] = await pool.query('SELECT status FROM bookings WHERE id = ?', [bookingId]);
  assert.equal(b.status, 'CANCELLED');
});

test('空档查询：维护窗口显示 MAINTENANCE、已约占显示 FULL（S-01）', async (t) => {
  if (!dbUp) return t.skip('数据库不可用');
  await resetTestData();
  await bookingService.createBooking(2, {
    resourceId: 1,
    startAt: at(3, 20),
    endAt: at(3, 21),
    headcount: 1,
  });
  const dateStr = new Date(at(3, 12).getTime() + 8 * 3600 * 1000).toISOString().slice(0, 10);
  const data = await availabilityService.getAvailability({ date: dateStr, resource_id: '1' });
  assert.ok(Array.isArray(data.slots));
  assert.equal(data.slots.length, 28, '08:00—22:00 共 28 个 30 分钟时隙');
  const maint = data.slots.filter((s) => s.state === 'MAINTENANCE').map((s) => s.start);
  assert.deepEqual(maint, ['12:00', '12:30']);
  // 20:00—21:00 的预约会占用 20:00/20:30，并把前后 20 分钟内的时隙也标为不可约（19:30、21:00）
  const full = data.slots.filter((s) => s.state === 'FULL').map((s) => s.start);
  assert.deepEqual(full, ['19:30', '20:00', '20:30', '21:00']);
  assert.equal(data.venues[0].free_count, 22);

  // 当天已经到开始时间的时隙应为 PAST，不能被当作可约（前端置灰显示“已过”）
  const tzNow = new Date(Date.now() + 8 * 3600 * 1000);
  const todayStr = tzNow.toISOString().slice(0, 10);
  const fixedNow = new Date(`${todayStr}T21:10:00+08:00`);
  const todayData = await availabilityService.getAvailability({ date: todayStr, resource_id: '1' }, fixedNow);
  assert.equal(todayData.slots.find((s) => s.start === '21:00').state, 'PAST');
  assert.equal(todayData.slots.find((s) => s.start === '21:30').state, 'FREE');
});
