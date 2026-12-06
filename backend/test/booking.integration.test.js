const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { ping, getPool, closePool } = require('../src/db/pool');
const service = require('../src/modules/booking/service');
const { releaseNoShow } = require('../src/jobs/release-no-show');

let dbUp = false;

const DAY = 24 * 3600 * 1000;

/** 以 Asia/Shanghai 构造「今天 + dayOffset 天 hh:mm」的时间 */
function at(dayOffset, hh, mm = 0) {
  const shifted = new Date(Date.now() + 8 * 3600 * 1000);
  return new Date(
    Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth(), shifted.getUTCDate() + dayOffset, hh - 8, mm, 0),
  );
}

async function cleanup() {
  const pool = getPool();
  await pool.query(
    `DELETE FROM operation_logs WHERE actor_id IN (1,2) OR actor_role = 'SYSTEM'`,
  );
  await pool.query(
    `DELETE FROM booking_slots WHERE booking_id IN (SELECT id FROM bookings WHERE user_id IN (1,2))`,
  );
  await pool.query('DELETE FROM bookings WHERE user_id IN (1,2)');
  await pool.query('DELETE FROM credit_records WHERE user_id IN (1,2)');
  await pool.query('DELETE FROM suspensions WHERE user_id IN (1,2)');
  await pool.query('DELETE FROM notifications WHERE user_id IN (1,2)');
  await pool.query('UPDATE users SET credit_score = 100 WHERE id IN (1,2)');
}

async function expectCode(promise, code) {
  try {
    await promise;
    assert.fail(`期望抛出 ${code}，实际成功`);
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
  await closePool();
});

test('下单成功：状态 PENDING、生成预约号、写入 2 个时隙', async (t) => {
  if (!dbUp) return t.skip('数据库不可用');
  const booking = await service.createBooking(1, {
    resourceId: 1,
    startAt: at(1, 15),
    endAt: at(1, 16),
    headcount: 2,
    remark: '小组讨论',
  });
  assert.equal(booking.status, 'PENDING');
  assert.match(booking.booking_no, /^ZY\d{12}\d{4}$/);
  assert.ok(booking.checkin_deadline);

  const [slots] = await getPool().query(
    'SELECT COUNT(*) AS n FROM booking_slots WHERE booking_id = ?',
    [booking.id],
  );
  assert.equal(slots[0].n, 2);
});

test('重复时段被拒（C-05 SLOT_CONFLICT）', async (t) => {
  if (!dbUp) return t.skip('数据库不可用');
  await expectCode(
    service.createBooking(2, { resourceId: 1, startAt: at(1, 15), endAt: at(1, 16), headcount: 1 }),
    'SLOT_CONFLICT',
  );
});

test('紧邻时段被拒（C-06 GAP_REQUIRED）', async (t) => {
  if (!dbUp) return t.skip('数据库不可用');
  await expectCode(
    service.createBooking(2, { resourceId: 1, startAt: at(1, 16), endAt: at(1, 17), headcount: 1 }),
    'GAP_REQUIRED',
  );
});

test('取消预约后时隙释放', async (t) => {
  if (!dbUp) return t.skip('数据库不可用');
  const booking = await service.createBooking(2, {
    resourceId: 1,
    startAt: at(1, 18),
    endAt: at(1, 19),
    headcount: 1,
  });
  const res = await service.cancelBooking(2, booking.id, 'TEMPORARY');
  assert.equal(res.status, 'CANCELLED');

  const [rows] = await getPool().query('SELECT status FROM bookings WHERE id = ?', [booking.id]);
  assert.equal(rows[0].status, 'CANCELLED');
  const [slots] = await getPool().query('SELECT COUNT(*) AS n FROM booking_slots WHERE booking_id = ?', [
    booking.id,
  ]);
  assert.equal(slots[0].n, 0);
});

test('并发抢同一时隙只有 1 条成功（C-07）', async (t) => {
  if (!dbUp) return t.skip('数据库不可用');
  const input = { resourceId: 1, startAt: at(2, 10), endAt: at(2, 11), headcount: 1 };
  const results = await Promise.allSettled([
    service.createBooking(1, input),
    service.createBooking(2, input),
  ]);
  const ok = results.filter((r) => r.status === 'fulfilled');
  const failed = results.filter((r) => r.status === 'rejected');
  assert.equal(ok.length, 1, '应只有 1 条成功');
  assert.equal(failed.length, 1);
  assert.ok(['SLOT_TAKEN', 'SLOT_CONFLICT'].includes(failed[0].reason.code), `实际 ${failed[0].reason.code}`);

  const [slots] = await getPool().query(
    `SELECT COUNT(*) AS n FROM booking_slots WHERE resource_id = 1 AND slot_start = ?`,
    [at(2, 10)],
  );
  assert.equal(slots[0].n, 1);
});

test('超时未签到：置 NO_SHOW、释放时隙、扣 10 分（C-08）', async (t) => {
  if (!dbUp) return t.skip('数据库不可用');
  const pool = getPool();
  const start = at(0, 6);
  const end = at(0, 7);
  const [ins] = await pool.query(
    `INSERT INTO bookings (booking_no, user_id, resource_id, start_at, end_at, headcount, status)
     VALUES ('ZYTESTN0001', 1, 1, ?, ?, 1, 'PENDING')`,
    [start, end],
  );
  const bookingId = ins.insertId;
  await pool.query(
    `INSERT INTO booking_slots (resource_id, slot_start, booking_id) VALUES (1, ?, ?), (1, ?, ?)`,
    [start, bookingId, new Date(start.getTime() + 30 * 60000), bookingId],
  );

  const released = await releaseNoShow({ now: new Date(start.getTime() + 16 * 60000) });
  assert.equal(released, 1);

  const [[booking]] = await pool.query('SELECT status FROM bookings WHERE id = ?', [bookingId]);
  assert.equal(booking.status, 'NO_SHOW');
  const [[slots]] = await pool.query('SELECT COUNT(*) AS n FROM booking_slots WHERE booking_id = ?', [
    bookingId,
  ]);
  assert.equal(slots.n, 0);
  const [[user]] = await pool.query('SELECT credit_score FROM users WHERE id = 1');
  assert.equal(user.credit_score, 90);
  const [[credit]] = await pool.query(
    `SELECT COUNT(*) AS n FROM credit_records WHERE user_id = 1 AND booking_id = ? AND delta = -10`,
    [bookingId],
  );
  assert.equal(credit.n, 1);
});

test('重复执行超时释放不会二次扣分（幂等）', async (t) => {
  if (!dbUp) return t.skip('数据库不可用');
  const released = await releaseNoShow({ now: new Date() });
  assert.equal(released, 0);
  const [[user]] = await getPool().query('SELECT credit_score FROM users WHERE id = 1');
  assert.equal(user.credit_score, 90);
});
void DAY;
