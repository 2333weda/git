const { AppError } = require('../../lib/errors');
const { withTransaction } = require('../../lib/tx');
const { toApiTime, addDays } = require('../../lib/time');
const { loadRules } = require('../rule/service');
const bookingRepo = require('../booking/repository');
const isManagerOf = require('../checkin/repository').isManagerOf;
const repo = require('./repository');

const MAX_IMAGES = 3;

/** S-05 提交申诉：仅 NO_SHOW 或被停权的预约可申诉，一条记录限一次 */
async function createAppeal(userId, bookingId, input) {
  const booking = await bookingRepo.findBookingById(bookingId);
  if (!booking) throw AppError.notFound('预约');
  if (booking.userId !== userId) throw new AppError('DATA_FORBIDDEN');

  const suspension = await bookingRepo.findActiveSuspension(userId, new Date());
  const appealable = booking.status === 'NO_SHOW' || suspension;
  if (!appealable) throw new AppError('STATE_INVALID', '仅爽约或停权记录可申诉');

  const exists = await repo.findByBooking(bookingId);
  if (exists) throw new AppError('STATE_INVALID', '该预约已提交过申诉');

  const images = Array.isArray(input.images) ? input.images : [];
  if (images.length > MAX_IMAGES) {
    throw AppError.validation([{ path: 'images', message: `最多 ${MAX_IMAGES} 张截图` }]);
  }

  const id = await repo.insertAppeal({
    bookingId,
    userId,
    content: String(input.content).slice(0, 200),
    images,
  });

  return {
    id,
    status: 'PENDING_REVIEW',
    deadline: toApiTime(addDays(new Date(), 3)),
    booking_no: booking.bookingNo,
  };
}

async function listMine(userId, query = {}) {
  const page = Math.max(1, Number(query.page) || 1);
  const pageSize = Math.min(100, Math.max(1, Number(query.page_size) || 20));
  const { rows, total } = await repo.listMine(userId, {
    limit: pageSize,
    offset: (page - 1) * pageSize,
  });
  return { items: rows, page, page_size: pageSize, total };
}

async function listForAdmin(actor, query = {}) {
  const rows = await repo.listForAdmin(actor, {
    status: query.status,
    limit: Math.min(100, Math.max(1, Number(query.page_size) || 20)),
    offset: ((Math.max(1, Number(query.page) || 1)) - 1) * Math.min(100, Number(query.page_size) || 20),
  });
  return rows;
}

/** 审核申诉：通过则回滚爽约（状态改回 CANCELLED）、返还信用分、解除停权 */
async function decide(actor, appealId, action, note) {
  const appeal = await repo.findById(appealId);
  if (!appeal) throw AppError.notFound('申诉');
  if (appeal.status !== 'PENDING_REVIEW') throw new AppError('STATE_INVALID', '该申诉已处理');

  if (actor.role === 'MANAGER') {
    const bound = await isManagerOf(actor.id, appeal.resourceId);
    if (!bound) throw new AppError('SCOPE_DENIED');
  } else if (actor.role !== 'COLLEGE_ADMIN') {
    throw new AppError('ROLE_FORBIDDEN');
  }

  const approve = action === 'approve';
  const rules = await loadRules();
  const now = new Date();

  await withTransaction(async (conn) => {
    const affected = await repo.updateStatus(conn, appealId, {
      status: approve ? 'ACCEPTED' : 'REJECTED',
      reviewerId: actor.id,
      note,
    });
    if (!affected) throw new AppError('STATE_INVALID', '该申诉已处理');

    if (approve) {
      if (appeal.bookingStatus === 'NO_SHOW') {
        await bookingRepo.updateStatus(conn, appeal.bookingId, {
          status: 'CANCELLED',
          cancelled_at: now,
          cancel_reason: 'OTHER',
        });
      }
      const user = await bookingRepo.findUser(appeal.userId, conn);
      const delta = Math.abs(rules.CREDIT_NO_SHOW);
      const balance = (user?.credit_score ?? 100) + delta;
      await bookingRepo.setCreditScore(conn, appeal.userId, balance);
      await bookingRepo.addCreditRecord(conn, {
        userId: appeal.userId,
        bookingId: appeal.bookingId,
        delta,
        balanceAfter: balance,
        reason: 'APPEAL_ROLLBACK',
        remark: '申诉成立，回滚一次爽约',
      });
      await conn.query(
        `UPDATE suspensions SET status = 'LIFTED', lifted_at = ?
          WHERE user_id = ? AND status = 'ACTIVE' AND end_at > ?`,
        [now, appeal.userId, now],
      );
      await bookingRepo.addNotification(conn, {
        userId: appeal.userId,
        type: 'APPEAL_RESULT',
        title: '申诉已受理通过',
        content: '爽约已撤销，信用分已返还',
        payload: { appeal_id: appealId },
      });
    } else {
      await bookingRepo.addNotification(conn, {
        userId: appeal.userId,
        type: 'APPEAL_RESULT',
        title: '申诉未通过',
        content: note || '请补充有效证明材料',
        payload: { appeal_id: appealId },
      });
    }

    await bookingRepo.addOperationLog(conn, {
      actorId: actor.id,
      actorRole: actor.role,
      actorName: actor.name,
      actionType: approve ? 'APPEAL_APPROVE' : 'APPEAL_REJECT',
      targetType: 'APPEAL',
      targetId: appealId,
      before: { status: appeal.status },
      after: { status: approve ? 'ACCEPTED' : 'REJECTED' },
    });
  });

  return { id: appealId, status: approve ? 'ACCEPTED' : 'REJECTED' };
}

module.exports = { createAppeal, listMine, listForAdmin, decide };
