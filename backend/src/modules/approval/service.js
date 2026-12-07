const { AppError } = require('../../lib/errors');
const { withTransaction } = require('../../lib/tx');
const { toApiTime, minutesBetween } = require('../../lib/time');
const { loadRules } = require('../rule/service');
const bookingRepo = require('../booking/repository');
const { makeBookingNo } = require('../booking/service');
const repo = require('./repository');
const { isManagerOf } = require('../checkin/repository');

const TYPES = ['OVER_LONG', 'CROSS_VENUE', 'COMPENSATION'];

function formatRequest(r) {
  return {
    id: r.id,
    applicant_id: r.applicantId,
    applicant_name: r.applicantName,
    resource_id: r.resourceId,
    resource_name: r.resourceName || null,
    start_at: toApiTime(r.startAt),
    end_at: toApiTime(r.endAt),
    request_type: r.requestType,
    reason: r.reason,
    status: r.status,
    review_note: r.reviewNote || null,
    reviewed_at: r.reviewedAt ? toApiTime(r.reviewedAt) : null,
    booking_id: r.bookingId || null,
    created_at: toApiTime(r.createdAt),
  };
}

/** 学生发起特殊预约申请（M-02） */
async function createRequest(userId, input) {
  if (!TYPES.includes(input.requestType)) {
    throw AppError.validation([{ path: 'request_type', message: `取值须为 ${TYPES.join(' / ')}` }]);
  }
  const startAt = new Date(input.startAt);
  const endAt = new Date(input.endAt);
  if (!(endAt > startAt)) throw new AppError('TIME_INVALID');
  const hours = minutesBetween(startAt, endAt) / 60;
  if (hours > 8) throw AppError.validation([{ path: 'end_at', message: '特殊预约单次不超过 8 小时' }]);

  if (input.resourceId) {
    const resource = await bookingRepo.findResource(input.resourceId);
    if (!resource) throw AppError.notFound('场地');
  }

  const id = await repo.insertRequest({
    applicantId: userId,
    resourceId: input.resourceId || null,
    startAt,
    endAt,
    requestType: input.requestType,
    reason: String(input.reason).slice(0, 200),
  });
  return formatRequest(await repo.findById(id));
}

async function listForAdmin(actor, query = {}) {
  const rows = await repo.listForAdmin(actor, { status: query.status });
  return rows.map((r) => ({ ...formatRequest(r), resource_name: r.resourceName || null }));
}

/**
 * 审批：通过后生成 source=ADMIN_APPROVAL 的预约。
 * 特殊预约跳过 C-01 窗口与 C-02 时长限制（这正是审批的意义），
 * 但仍强制校验粒度、时间顺序、维护窗口、重叠与间隔。
 */
async function decide(actor, requestId, action, note) {
  const request = await repo.findById(requestId);
  if (!request) throw AppError.notFound('审批单');
  if (request.status !== 'PENDING') throw new AppError('STATE_INVALID', '该审批单已处理');
  if (request.applicantId === actor.id) throw new AppError('DATA_FORBIDDEN', '不得审批本人提交的申请');

  if (actor.role === 'MANAGER') {
    if (request.requestType === 'CROSS_VENUE') throw new AppError('ROLE_FORBIDDEN', '跨场地申请需学院管理员审批');
    if (!request.resourceId || !(await isManagerOf(actor.id, request.resourceId))) {
      throw new AppError('SCOPE_DENIED');
    }
  } else if (actor.role !== 'COLLEGE_ADMIN') {
    throw new AppError('ROLE_FORBIDDEN');
  }

  if (action === 'reject') {
    await withTransaction(async (conn) => {
      const affected = await repo.updateStatus(conn, requestId, {
        status: 'REJECTED',
        reviewerId: actor.id,
        note,
      });
      if (!affected) throw new AppError('STATE_INVALID', '该审批单已处理');
      await bookingRepo.addNotification(conn, {
        userId: request.applicantId,
        type: 'APPEAL_RESULT',
        title: '特殊预约未通过',
        content: note || '请调整时段后重新申请',
      });
      await bookingRepo.addOperationLog(conn, {
        actorId: actor.id,
        actorRole: actor.role,
        actorName: actor.name,
        actionType: 'APPROVAL_REJECT',
        targetType: 'APPROVAL',
        targetId: requestId,
        before: { status: 'PENDING' },
        after: { status: 'REJECTED' },
      });
    });
    return { id: requestId, status: 'REJECTED' };
  }

  const rules = await loadRules();
  const startAt = new Date(request.startAt);
  const endAt = new Date(request.endAt);
  const resourceId = request.resourceId;
  if (!resourceId) throw new AppError('VALIDATION_ERROR', '跨场地借用需先补充场地');

  const [maintenanceWindows, existingBookings, neighbors] = await Promise.all([
    bookingRepo.listMaintenanceWindows(resourceId, startAt, endAt),
    bookingRepo.listOverlapping(resourceId, startAt, endAt),
    bookingRepo.listNeighbors(resourceId, startAt, endAt),
  ]);

  const { checkAlign, checkTimeOrder, checkMaintenance, checkOverlap, checkGap } = require('../../rules');
  checkAlign({ startAt, endAt }, rules); // C-03
  checkTimeOrder({ startAt, endAt }); // C-04
  checkMaintenance({ startAt, endAt }, maintenanceWindows); // C-10
  checkOverlap({ startAt, endAt }, existingBookings); // C-05
  checkGap({ startAt, endAt }, neighbors, rules); // C-06

  const bookingId = await withTransaction(async (conn) => {
    let id = null;
    for (let attempt = 0; attempt < 5 && id === null; attempt += 1) {
      try {
        id = await bookingRepo.insertBooking(conn, {
          bookingNo: makeBookingNo(),
          userId: request.applicantId,
          resourceId,
          startAt,
          endAt,
          headcount: 1,
          remark: request.reason,
          source: 'ADMIN_APPROVAL',
        });
      } catch (err) {
        if (err.code === 'ER_DUP_ENTRY' && attempt < 4) continue;
        throw err;
      }
    }
    try {
      await bookingRepo.insertSlots(conn, resourceId, startAt, endAt, id, rules.MIN_SLOT_MINUTES);
    } catch (err) {
      if (err.code === 'ER_DUP_ENTRY') throw new AppError('SLOT_TAKEN');
      throw err;
    }
    const affected = await repo.updateStatus(conn, requestId, {
      status: 'APPROVED',
      reviewerId: actor.id,
      note,
      bookingId: id,
    });
    if (!affected) throw new AppError('STATE_INVALID', '该审批单已处理');
    await conn.query('UPDATE bookings SET approval_id = ? WHERE id = ?', [requestId, id]);
    await bookingRepo.addNotification(conn, {
      userId: request.applicantId,
      type: 'BOOKING_OK',
      title: '特殊预约已通过',
      content: note || '请按时到场签到',
      payload: { booking_id: id },
    });
    await bookingRepo.addOperationLog(conn, {
      actorId: actor.id,
      actorRole: actor.role,
      actorName: actor.name,
      actionType: 'APPROVAL_APPROVE',
      targetType: 'APPROVAL',
      targetId: requestId,
      before: { status: 'PENDING' },
      after: { status: 'APPROVED', booking_id: id },
    });
    return id;
  });

  return { id: requestId, status: 'APPROVED', booking_id: bookingId };
}

async function listMine(userId) {
  const rows = await repo.listMine(userId);
  return rows.map((r) => ({
    id: r.id,
    resource_name: r.resourceName || null,
    start_at: toApiTime(r.startAt),
    end_at: toApiTime(r.endAt),
    request_type: r.requestType,
    reason: r.reason,
    status: r.status,
    review_note: r.reviewNote || null,
    reviewed_at: r.reviewedAt ? toApiTime(r.reviewedAt) : null,
    booking_id: r.bookingId || null,
    created_at: toApiTime(r.createdAt),
  }));
}

module.exports = { createRequest, listForAdmin, decide, formatRequest, listMine };
