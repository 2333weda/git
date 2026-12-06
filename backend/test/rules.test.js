const { test } = require('node:test');
const assert = require('node:assert/strict');
const { validateBooking, checkGap } = require('../src/rules');
const { config } = require('../src/config');

const RULES = { ...config.rules };

/** 上海本地时间 */
const at = (s) => new Date(`2026-11-22T${s}+08:00`);
const NOW = at('09:00:00');

function runBooking(input, ctx = {}) {
  return validateBooking({ startAt: input.start, endAt: input.end }, {
    rules: RULES,
    now: NOW,
    suspendedUntil: null,
    maintenanceWindows: [],
    existingBookings: [],
    neighbors: [],
    ...ctx,
  });
}

function expectCode(fn, code) {
  try {
    fn();
    assert.fail(`期望抛出 ${code}，实际没有异常`);
  } catch (err) {
    assert.equal(err.code, code, `期望 ${code}，实际 ${err.code}: ${err.message}`);
  }
}

test('TC-01 正常预约通过', () => {
  assert.equal(runBooking({ start: at('14:00:00'), end: at('15:00:00') }), true);
});

test('TC-11 时长 4 小时允许，4 小时 30 分拒绝（C-02）', () => {
  assert.equal(runBooking({ start: at('14:00:00'), end: at('18:00:00') }), true);
  expectCode(() => runBooking({ start: at('14:00:00'), end: at('18:30:00') }), 'DURATION_EXCEEDED');
});

test('TC-10 非 30 分钟整数倍拒绝（C-03）', () => {
  expectCode(() => runBooking({ start: at('09:00:00'), end: at('09:50:00') }), 'SLOT_ALIGN_INVALID');
});

test('TC-14 结束早于开始拒绝（C-04）', () => {
  expectCode(() => runBooking({ start: at('15:00:00'), end: at('14:00:00') }), 'TIME_INVALID');
});

test('TC-09 跨天拒绝（C-04）', () => {
  expectCode(
    () => runBooking({ start: at('23:30:00'), end: new Date('2026-11-23T00:30:00+08:00') }),
    'TIME_INVALID',
  );
});

test('TC-06 紧邻（间隔 0）拒绝（C-06）', () => {
  expectCode(
    () =>
      runBooking(
        { start: at('11:00:00'), end: at('12:00:00') },
        { neighbors: [{ startAt: at('10:00:00'), endAt: at('11:00:00') }] },
      ),
    'GAP_REQUIRED',
  );
});

test('TC-07 间隔 30 分钟（30 分钟网格上的最小合法间隔）允许（C-06）', () => {
  assert.equal(
    runBooking(
      { start: at('11:30:00'), end: at('12:00:00') },
      { neighbors: [{ startAt: at('10:00:00'), endAt: at('11:00:00') }] },
    ),
    true,
  );
});

test('SRS 冲突：TC-07 的 11:20 起点违反 C-03，当前实现按 C-03 拒绝', () => {
  // 需求说明书 TC-07 写「11:20—12:00 间隔正好 20 分钟允许」，
  // 但 C-03 要求时间为 30 分钟整数倍；两者无法同时满足，待老师确认后调整。
  expectCode(() => runBooking({ start: at('11:20:00'), end: at('12:00:00') }), 'SLOT_ALIGN_INVALID');
});

test('TC-08 时段重叠拒绝（C-05）', () => {
  expectCode(
    () =>
      runBooking(
        { start: at('10:30:00'), end: at('11:30:00') },
        { existingBookings: [{ startAt: at('10:00:00'), endAt: at('11:00:00'), bookingNo: 'ZY1' }] },
      ),
    'SLOT_CONFLICT',
  );
});

test('TC-13 维护窗口重叠拒绝（C-10）', () => {
  expectCode(
    () =>
      runBooking(
        { start: at('12:30:00'), end: at('13:30:00') },
        { maintenanceWindows: [{ startAt: at('12:00:00'), endAt: at('13:00:00') }] },
      ),
    'MAINTENANCE_WINDOW',
  );
});

test('TC-12 第 14 天可约、第 15 天拒绝（C-01）', () => {
  const day14 = new Date('2026-12-06T09:00:00+08:00');
  const day14End = new Date('2026-12-06T10:00:00+08:00');
  assert.equal(runBooking({ start: day14, end: day14End }), true);

  const day15 = new Date('2026-12-07T09:00:00+08:00');
  const day15End = new Date('2026-12-07T10:00:00+08:00');
  expectCode(() => runBooking({ start: day15, end: day15End }), 'WINDOW_EXCEEDED');
});

test('C-09 停权优先于其他校验', () => {
  expectCode(
    () =>
      runBooking(
        { start: new Date('2026-12-20T09:00:00+08:00'), end: new Date('2026-12-20T10:00:00+08:00') },
        { suspendedUntil: new Date('2026-12-08T00:00:00+08:00') },
      ),
    'SUSPENDED',
  );
});

test('C-06 两侧都判：与后一段间隔不足同样拒绝', () => {
  expectCode(
    () =>
      checkGap(
        { startAt: at('10:00:00'), endAt: at('11:00:00') },
        [{ startAt: at('11:10:00'), endAt: at('12:00:00') }],
        RULES,
      ),
    'GAP_REQUIRED',
  );
});
