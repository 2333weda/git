const { AppError } = require('../../lib/errors');
const { validateBooking } = require('../../rules');
const { loadRules } = require('../rule/service');
const repo = require('./repository');
const { withTransaction } = require('../../lib/tx');
const { toApiTime, addMinutes } = require('../../lib/time');

/** 生成对外预约号：ZY + yyyyMMddHHmm + 4 位随机 */
function makeBookingNo(now = new Date()) {
  const shifted = new Date(now.getTime() + 8 * 3600 * 1000);
  const p = (n) => String(n).padStart(2, '0');
  const ts =
    `${shifted.getUTCFullYear()}${p(shifted.getUTCMonth() + 1)}${p(shifted.getUTCDate())}` +
    `${p(shifted.getUTCHours())}${p(shifted.getUTCMinutes())}`;
  const rand = String(Math.floor(Math.random() * 10000)).padStart(4, '0');
  return `ZY${ts}${rand}`;
}

function formatBooking(b, rules = { NO_SHOW_MINUTES: 15 }) {
  if (!b) return null;
  const base = {
    id: b.id,
    booking_no: b.bookingNo,
    status: b.status,
    resource: { id: b.resourceId, name: b.resourceName, building: b.building },
    start_at: toApiTime(b.startAt),
    end_at: toApiTime(b.endAt),
    headcount: b.headcount,
    remark: b.remark || null,
    created_at: toApiTime(b.createdAt),
  };
  if (b.status === 'PENDING') {
    base.checkin_deadline = toApiTime(addMinutes(b.startAt, rules.NO_SHOW_MINUTES ?? 15));
  }
  if (b.cancelledAt) base.cancelled_at = toApiTime(b.cancelledAt);
  if (b.noShowAt) base.no_show_at = toApiTime(b.noShowAt);
  return base;
}

function actorOf(ip) {
  return { ip };
}

/**
 * 提交预约：固定校验顺序 → 事务内写 bookings + booking_slots。
 * 时隙唯一索引冲突即并发抢占，返回 409 SLOT_TAKEN。
 */
async function createBooking(userId, input, ctx = {}) {
  const rules = await loadRules();
  const now = ctx.now || new Date();

  const user = await repo.findUser(userId);
  if (!user) throw new AppError('DATA_FORBIDDEN');
  if (user.status !== 'ACTIVE') throw new AppError('TOKEN_DISABLED');

  const resource = await repo.findResource(input.resourceId);
  if (!resource) throw AppError.notFound('场地');
  if (resource.status !== 'ACTIVE') throw new AppError('STATE_INVALID', '该场地当前不可预约');
  if (input.headcount > resource.capacity) {
    throw AppError.validation([{ path: 'headcount', message: `不得超过场地容量 ${resource.capacity}` }]);
  }

  const startAt = new Date(input.startAt);
  const endAt = new Date(input.endAt);

  const suspension = await repo.findActiveSuspension(userId, now);
  const [maintenanceWindows, existingBookings, neighbors] = await Promise.all([
    repo.listMaintenanceWindows(resource.id, startAt, endAt),
    repo.listOverlapping(resource.id, startAt, endAt),
    repo.listNeighbors(resource.id, startAt, endAt),
  ]);

  validateBooking(
    { startAt, endAt },
    {
      rules,
      now,
      suspendedUntil: suspension ? suspension.endAt : null,
      maintenanceWindows,
      existingBookings,
      neighbors,
    },
  );

  let bookingId;
  try {
    bookingId = await withTransaction(async (conn) => {
    let id = null;
    for (let attempt = 0; attempt < 5 && id === null; attempt += 1) {
      try {
        id = await repo.insertBooking(conn, {
          bookingNo: makeBookingNo(now),
          userId,
          resourceId: resource.id,
          startAt,
          endAt,
          headcount: input.headcount,
          remark: input.remark,
        });
      } catch (err) {
        if (err.code === 'ER_DUP_ENTRY' && attempt < 4) continue;
        throw err;
      }
    }

    try {
      await repo.insertSlots(conn, resource.id, startAt, endAt, id, rules.MIN_SLOT_MINUTES);
    } catch (err) {
      // 唯一索引冲突或 InnoDB 死锁/锁等待，都视为并发抢占，统一返回 409 而不是 500
      if (['ER_DUP_ENTRY', 'ER_LOCK_DEADLOCK', 'ER_LOCK_WAIT_TIMEOUT'].includes(err.code)) {
        throw new AppError('SLOT_TAKEN', '该时段刚被他人约走，请重新选择');
      }
      throw err;
    }

    await repo.addNotification(conn, {
      userId,
      type: 'BOOKING_OK',
      title: '预约成功',
      content: `${resource.name}（${toApiTime(startAt).slice(5, 16)}）`,
      payload: { booking_id: id },
    });

      return id;
    });
  } catch (err) {
    // 事务内任意位置出现唯一键冲突 / InnoDB 死锁 / 锁等待，都视为并发抢占，返回 409
    if (['ER_DUP_ENTRY', 'ER_LOCK_DEADLOCK', 'ER_LOCK_WAIT_TIMEOUT'].includes(err.code)) {
      throw new AppError('SLOT_TAKEN', '该时段刚被他人约走，请重新选择');
    }
    throw err;
  }

  return formatBooking(await repo.findBookingById(bookingId), rules);
}

async function listMyBookings(userId, query) {
  const page = Math.max(1, Number(query.page) || 1);
  const pageSize = Math.min(100, Math.max(1, Number(query.pageSize) || 20));
  const { rows, total } = await repo.listBookings({
    userId,
    status: query.status,
    from: query.from,
    to: query.to,
    limit: pageSize,
    offset: (page - 1) * pageSize,
  });
  const rules = await loadRules();
  return {
    items: rows.map((r) => formatBooking(r, rules)),
    page,
    page_size: pageSize,
    total,
  };
}

async function getBooking(userId, bookingId, role = 'STUDENT') {
  const booking = await repo.findBookingById(bookingId);
  if (!booking) throw AppError.notFound('预约');
  const isOwner = booking.userId === userId;
  if (!isOwner && role !== 'COLLEGE_ADMIN') {
    throw new AppError('DATA_FORBIDDEN');
  }
  const rules = await loadRules();
  return formatBooking(booking, rules);
}

async function cancelBooking(userId, bookingId, reason, ctx = {}) {
  const booking = await repo.findBookingById(bookingId);
  if (!booking) throw AppError.notFound('预约');
  if (booking.userId !== userId) throw new AppError('DATA_FORBIDDEN');
  if (booking.status !== 'PENDING') throw new AppError('STATE_INVALID', '仅待签到的预约可取消');
  if (new Date(booking.startAt) <= (ctx.now || new Date())) {
    throw new AppError('STATE_INVALID', '预约已开始，无法取消');
  }

  await withTransaction(async (conn) => {
    const affected = await repo.updateStatus(conn, bookingId, {
      status: 'CANCELLED',
      cancelled_at: new Date(),
      cancel_reason: reason || 'OTHER',
    });
    if (!affected) throw new AppError('STATE_INVALID');
    await repo.deleteSlots(conn, bookingId);
    await repo.addNotification(conn, {
      userId,
      type: 'VENUE_CLOSED',
      title: '预约已取消',
      content: '时段已释放，可重新预约',
      payload: { booking_id: bookingId },
    });
    await repo.addOperationLog(conn, {
      actorId: userId,
      actorRole: 'STUDENT',
      actionType: 'BOOKING_CANCEL',
      targetType: 'BOOKING',
      targetId: bookingId,
      before: { status: booking.status },
      after: { status: 'CANCELLED' },
      ...actorOf(ctx.ip),
    });
  });

  return { status: 'CANCELLED', released: true };
}

async function finishBooking(userId, bookingId, ctx = {}) {
  const booking = await repo.findBookingById(bookingId);
  if (!booking) throw AppError.notFound('预约');
  if (booking.userId !== userId) throw new AppError('DATA_FORBIDDEN');
  if (booking.status !== 'CHECKED_IN') throw new AppError('STATE_INVALID', '仅已签到的预约可提前结束');

  await withTransaction(async (conn) => {
    const affected = await repo.updateStatus(conn, bookingId, {
      status: 'COMPLETED',
      finished_at: new Date(),
    });
    if (!affected) throw new AppError('STATE_INVALID');
    await repo.deleteSlots(conn, bookingId);
  });

  return { status: 'COMPLETED', released: true };
}

module.exports = {
  makeBookingNo,
  formatBooking,
  createBooking,
  listMyBookings,
  getBooking,
  cancelBooking,
  finishBooking,
};
