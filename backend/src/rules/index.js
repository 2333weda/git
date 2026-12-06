/**
 * 规则校验器：C-01 ~ C-10 每条一个纯函数。
 * 输入为普通对象，输出 null 或抛 AppError；不访问数据库，便于单测直接对应 TC 用例。
 */
const { AppError } = require('../lib/errors');
const { isSameLocalDay, minutesBetween, isAligned, addDays, localDateKey, toApiTime } = require('../lib/time');

/** C-09 停权 */
function checkSuspended({ suspendedUntil }, now = new Date()) {
  if (suspendedUntil && new Date(suspendedUntil) > now) {
    throw new AppError('SUSPENDED', `已暂停预约至 ${toApiTime(suspendedUntil).slice(0, 10)}`, {
      suspended_until: toApiTime(suspendedUntil),
    });
  }
}

/**
 * C-01 提前预约窗口：只可约 [now, 今天 + N 天] 的时段。
 * 按自然日比较，第 N+1 天整体拒绝；示例：今天 11-22、N=14 时，12-06 全天可约，12-07 拒绝。
 */
function checkWindow({ startAt, endAt }, rules, now = new Date()) {
  const start = new Date(startAt);
  const end = new Date(endAt);
  if (start < now) {
    throw new AppError('WINDOW_EXCEEDED', '不能预约已经过去的时段');
  }
  const maxDate = localDateKey(addDays(now, rules.BOOKING_WINDOW_DAYS));
  if (localDateKey(end) > maxDate) {
    throw new AppError(
      'WINDOW_EXCEEDED',
      `仅可预约 ${rules.BOOKING_WINDOW_DAYS} 天内（至 ${maxDate}）的时段`,
      { max_date: maxDate },
    );
  }
}

/** C-03 粒度 */
function checkAlign({ startAt, endAt }, rules) {
  const g = rules.MIN_SLOT_MINUTES;
  if (!isAligned(startAt, g) || !isAligned(endAt, g)) {
    throw new AppError('SLOT_ALIGN_INVALID', `时间须为 ${g} 分钟整数倍`);
  }
}

/** C-02 单次最长时长（等于上限允许） */
function checkDuration({ startAt, endAt }, rules) {
  const duration = minutesBetween(startAt, endAt);
  if (duration > rules.MAX_DURATION_MINUTES) {
    throw new AppError('DURATION_EXCEEDED', `单次最长 ${rules.MAX_DURATION_MINUTES / 60} 小时`);
  }
}

/** C-04 时间顺序与跨天 */
function checkTimeOrder({ startAt, endAt }) {
  const start = new Date(startAt);
  const end = new Date(endAt);
  if (end <= start || !isSameLocalDay(start, end)) {
    throw new AppError('TIME_INVALID', '结束时间须晚于开始时间，且不可跨天');
  }
}

/** C-10 维护窗口（与任一窗口重叠即拒绝） */
function checkMaintenance({ startAt, endAt }, windows = []) {
  const s = new Date(startAt).getTime();
  const e = new Date(endAt).getTime();
  const hit = windows.find((w) => s < new Date(w.endAt).getTime() && e > new Date(w.startAt).getTime());
  if (hit) {
    throw new AppError('MAINTENANCE_WINDOW', '该时段场地维护中', {
      windows: windows.map((w) => ({ start: toApiTime(w.startAt), end: toApiTime(w.endAt) })),
    });
  }
}

/** C-05 时段重叠（首尾相接不算重叠） */
function checkOverlap({ startAt, endAt }, existing = []) {
  const s = new Date(startAt).getTime();
  const e = new Date(endAt).getTime();
  const hit = existing.find(
    (b) => s < new Date(b.endAt).getTime() && e > new Date(b.startAt).getTime(),
  );
  if (hit) {
    throw new AppError('SLOT_CONFLICT', '该时段已被预约', { conflict_with: hit.bookingNo });
  }
}

/** C-06 相邻间隔：前后两侧各判一次，等于 gap 允许 */
function checkGap({ startAt, endAt }, neighbors = [], rules) {
  const gap = rules.GAP_MINUTES;
  const s = new Date(startAt).getTime();
  const e = new Date(endAt).getTime();
  for (const n of neighbors) {
    const ns = new Date(n.startAt).getTime();
    const ne = new Date(n.endAt).getTime();
    const distance = s >= ne ? (s - ne) / 60000 : (ns - e) / 60000;
    if (distance < gap) {
      throw new AppError('GAP_REQUIRED', `与前后预约需间隔 ${gap} 分钟`);
    }
  }
}

/**
 * 按需求说明书 3.2 的固定顺序执行（C-07 并发由数据库唯一索引兜底，不在此链中）。
 * 遇到第一个不满足的条件即抛出，不同时返回多个错误。
 *
 * @param {{startAt: Date|string, endAt: Date|string}} input
 * @param {object} ctx { rules, now, suspendedUntil, maintenanceWindows, existingBookings, neighbors }
 */
function validateBooking(input, ctx) {
  const rules = ctx.rules;
  const now = ctx.now || new Date();
  checkSuspended({ suspendedUntil: ctx.suspendedUntil }, now); // C-09
  checkWindow(input, rules, now); // C-01
  checkAlign(input, rules); // C-03
  checkDuration(input, rules); // C-02
  checkTimeOrder(input); // C-04
  checkMaintenance(input, ctx.maintenanceWindows); // C-10
  checkOverlap(input, ctx.existingBookings); // C-05
  checkGap(input, ctx.neighbors, rules); // C-06
  return true;
}

module.exports = {
  checkSuspended,
  checkWindow,
  checkAlign,
  checkDuration,
  checkTimeOrder,
  checkMaintenance,
  checkOverlap,
  checkGap,
  validateBooking,
};
