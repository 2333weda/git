const { AppError } = require('../../lib/errors');
const { withTransaction } = require('../../lib/tx');
const { addMinutes, toApiTime } = require('../../lib/time');
const { loadRules } = require('../rule/service');
const bookingRepo = require('../booking/repository');
const repo = require('./repository');
const { verifyVenueToken } = require('../../lib/venue-token');

/** 学生扫码签到（S-03）：窗口为开始前 15 分钟至开始后 15 分钟 */
async function checkin(userId, bookingId, venueToken, ctx = {}) {
  const rules = await loadRules();
  const now = ctx.now || new Date();
  const booking = await bookingRepo.findBookingById(bookingId);
  if (!booking) throw AppError.notFound('预约');
  if (booking.userId !== userId) throw new AppError('DATA_FORBIDDEN');
  if (booking.status !== 'PENDING') throw new AppError('STATE_INVALID', '该预约当前不可签到');

  const start = new Date(booking.startAt);
  const windowStart = addMinutes(start, -rules.NO_SHOW_MINUTES);
  const windowEnd = addMinutes(start, rules.NO_SHOW_MINUTES);
  if (now < windowStart || now > windowEnd) {
    throw new AppError('STATE_INVALID', '不在签到时间窗口内');
  }
  if (!verifyVenueToken(booking.resourceId, venueToken, now)) {
    throw new AppError('STATE_INVALID', '签到码无效或已过期');
  }

  await withTransaction(async (conn) => {
    const affected = await repo.markCheckedIn(conn, bookingId, now);
    if (!affected) throw new AppError('STATE_INVALID', '该预约已被处理');
    await repo.insertCheckin(conn, { bookingId, method: 'QR', operatorId: userId });
    await bookingRepo.addNotification(conn, {
      userId,
      type: 'CHECKIN_REMIND',
      title: '签到成功',
      content: `已于 ${toApiTime(now).slice(11, 16)} 签到`,
      payload: { booking_id: bookingId },
    });
    await bookingRepo.addOperationLog(conn, {
      actorId: userId,
      actorRole: 'STUDENT',
      actionType: 'BOOKING_CHECKIN',
      targetType: 'BOOKING',
      targetId: bookingId,
      before: { status: 'PENDING' },
      after: { status: 'CHECKED_IN' },
      ip: ctx.ip,
    });
  });

  return {
    status: 'CHECKED_IN',
    checked_in_at: toApiTime(now),
    resource: { id: booking.resourceId, name: booking.resourceName },
  };
}

/** 管理员补录（必须填原因），只能补录本人绑定场地的待签到预约 */
async function adminCheckin(actor, bookingId, remark, ctx = {}) {
  if (!remark || !String(remark).trim()) {
    throw AppError.validation([{ path: 'remark', message: '补录必须填写原因' }]);
  }
  const booking = await bookingRepo.findBookingById(bookingId);
  if (!booking) throw AppError.notFound('预约');

  if (actor.role === 'MANAGER') {
    const bound = await repo.isManagerOf(actor.id, booking.resourceId);
    if (!bound) throw new AppError('SCOPE_DENIED');
  } else if (actor.role !== 'COLLEGE_ADMIN') {
    throw new AppError('ROLE_FORBIDDEN');
  }

  const now = ctx.now || new Date();
  if (booking.status !== 'PENDING') throw new AppError('STATE_INVALID', '该预约当前不可补录');
  if (new Date(booking.endAt) <= now) throw new AppError('STATE_INVALID', '预约已结束，无法补录');

  await withTransaction(async (conn) => {
    const affected = await repo.markCheckedIn(conn, bookingId, now);
    if (!affected) throw new AppError('STATE_INVALID', '该预约已被处理');
    await repo.insertCheckin(conn, {
      bookingId,
      method: 'ADMIN',
      operatorId: actor.id,
      remark: String(remark).slice(0, 100),
    });
    await bookingRepo.addOperationLog(conn, {
      actorId: actor.id,
      actorRole: actor.role,
      actorName: actor.name,
      actionType: 'BOOKING_CHECKIN_ADMIN',
      targetType: 'BOOKING',
      targetId: bookingId,
      before: { status: 'PENDING' },
      after: { status: 'CHECKED_IN' },
      ip: ctx.ip,
    });
    await bookingRepo.addNotification(conn, {
      userId: booking.userId,
      type: 'CHECKIN_REMIND',
      title: '管理员已补录签到',
      content: String(remark).slice(0, 100),
      payload: { booking_id: bookingId },
    });
  });

  return { status: 'CHECKED_IN', method: 'ADMIN', checked_in_at: toApiTime(now) };
}

module.exports = { checkin, adminCheckin };
