const express = require('express');
const { z } = require('zod');
const { authRequired } = require('../../middlewares/auth');
const { validate } = require('../../middlewares/validate');
const { getPool } = require('../../db/pool');
const { AppError } = require('../../lib/errors');
const { toApiTime } = require('../../lib/time');
const { isManagerOf } = require('../checkin/repository');

const router = express.Router();

router.use(authRequired, requireRoleGuard());

function requireRoleGuard() {
  return (req, _res, next) => {
    if (!['MANAGER', 'COLLEGE_ADMIN'].includes(req.user && req.user.role)) {
      return next(new AppError('ROLE_FORBIDDEN'));
    }
    return next();
  };
}

async function boundIds(actor) {
  if (actor.role !== 'MANAGER') return null;
  const [rows] = await getPool().query(
    'SELECT resource_id AS id FROM resource_managers WHERE user_id = ?',
    [actor.id],
  );
  return rows.map((r) => r.id);
}

/** 管理端预约列表：按日期/状态/场地筛选，MANAGER 只看绑定场地 */
router.get('/', async (req, res, next) => {
  try {
    const where = [];
    const params = [];
    const bound = await boundIds(req.user);
    if (bound) {
      where.push('b.resource_id IN (?)');
      params.push(bound);
    }
    if (req.query.resource_id) {
      const rid = Number(req.query.resource_id);
      if (bound && !bound.includes(rid)) throw new AppError('SCOPE_DENIED');
      where.push('b.resource_id = ?');
      params.push(rid);
    }
    if (req.query.status) {
      where.push('b.status = ?');
      params.push(req.query.status);
    }
    if (req.query.date) {
      where.push('DATE(b.start_at) = ?');
      params.push(req.query.date);
    }
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const [rows] = await getPool().query(
      `SELECT b.id, b.booking_no AS bookingNo, b.user_id AS userId, u.name AS userName,
              b.resource_id AS resourceId, r.name AS resourceName,
              b.start_at AS startAt, b.end_at AS endAt, b.status, b.headcount,
              b.checked_in_at AS checkedInAt, b.source
         FROM bookings b
         JOIN users u ON u.id = b.user_id
         JOIN resources r ON r.id = b.resource_id
        ${whereSql}
        ORDER BY b.start_at DESC LIMIT 200`,
      params,
    );
    res.json({
      data: {
        items: rows.map((r) => ({
          id: r.id,
          booking_no: r.bookingNo,
          user_name: r.userName,
          resource_name: r.resourceName,
          start_at: toApiTime(r.startAt),
          end_at: toApiTime(r.endAt),
          status: r.status,
          headcount: r.headcount,
          source: r.source,
        })),
        total: rows.length,
      },
      request_id: req.id,
    });
  } catch (err) {
    next(err);
  }
});

/** 管理端取消预约（释放时隙），补录签到另有接口 */
router.post('/:id/cancel', validate(z.object({ note: z.string().max(200).optional() })), async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const [[booking]] = await getPool().query('SELECT resource_id AS resourceId, status FROM bookings WHERE id = ?', [id]);
    if (!booking) throw AppError.notFound('预约');
    if (req.user.role === 'MANAGER' && !(await isManagerOf(req.user.id, booking.resourceId))) {
      throw new AppError('SCOPE_DENIED');
    }
    if (!['PENDING', 'CHECKED_IN'].includes(booking.status)) throw new AppError('STATE_INVALID');
    const conn = await getPool().getConnection();
    try {
      await conn.beginTransaction();
      await conn.query("UPDATE bookings SET status = 'CANCELLED', cancelled_at = NOW(), cancel_reason = 'OTHER' WHERE id = ?", [id]);
      await conn.query('DELETE FROM booking_slots WHERE booking_id = ?', [id]);
      await conn.commit();
    } catch (err) {
      await conn.rollback();
      throw err;
    } finally {
      conn.release();
    }
    res.json({ data: { id, status: 'CANCELLED' }, request_id: req.id });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
