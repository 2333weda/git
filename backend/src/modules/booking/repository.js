const { getPool } = require('../../db/pool');

const ACTIVE_STATUSES = ['PENDING', 'CHECKED_IN'];

async function findUser(userId, conn = getPool()) {
  const [rows] = await conn.query(
    'SELECT id, name, role, status, credit_score FROM users WHERE id = ? LIMIT 1',
    [userId],
  );
  return rows[0] || null;
}

async function findResource(resourceId, conn = getPool()) {
  const [rows] = await conn.query(
    `SELECT id, code, name, building, capacity, open_hour, close_hour, status
       FROM resources WHERE id = ? LIMIT 1`,
    [resourceId],
  );
  return rows[0] || null;
}

/** 与 [startAt, endAt) 有交集的维护窗口 */
async function listMaintenanceWindows(resourceId, startAt, endAt, conn = getPool()) {
  const [rows] = await conn.query(
    `SELECT id, start_at AS startAt, end_at AS endAt
       FROM maintenance_windows
      WHERE resource_id = ? AND start_at < ? AND end_at > ?`,
    [resourceId, endAt, startAt],
  );
  return rows;
}

/** 同场地、同状态、与目标区间重叠的预约（C-05） */
async function listOverlapping(resourceId, startAt, endAt, conn = getPool()) {
  const [rows] = await conn.query(
    `SELECT id, booking_no AS bookingNo, start_at AS startAt, end_at AS endAt, status
       FROM bookings
      WHERE resource_id = ? AND status IN (?) AND start_at < ? AND end_at > ?`,
    [resourceId, ACTIVE_STATUSES, endAt, startAt],
  );
  return rows;
}

/** 目标时段前后 4 小时内的预约，用于 C-06 相邻间隔判断 */
async function listNeighbors(resourceId, startAt, endAt, conn = getPool()) {
  const [rows] = await conn.query(
    `SELECT id, booking_no AS bookingNo, start_at AS startAt, end_at AS endAt
       FROM bookings
      WHERE resource_id = ? AND status IN (?)
        AND start_at >= DATE_SUB(?, INTERVAL 4 HOUR)
        AND start_at <= DATE_ADD(?, INTERVAL 4 HOUR)`,
    [resourceId, ACTIVE_STATUSES, startAt, endAt],
  );
  return rows;
}

/** 当前有效的停权记录（C-09） */
async function findActiveSuspension(userId, now, conn = getPool()) {
  const [rows] = await conn.query(
    `SELECT id, end_at AS endAt FROM suspensions
      WHERE user_id = ? AND status = 'ACTIVE' AND end_at > ? LIMIT 1`,
    [userId, now],
  );
  return rows[0] || null;
}

async function insertBooking(conn, b) {
  const [result] = await conn.query(
    `INSERT INTO bookings
       (booking_no, user_id, resource_id, start_at, end_at, headcount, remark, status, source)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'PENDING', ?)`,
    [b.bookingNo, b.userId, b.resourceId, b.startAt, b.endAt, b.headcount, b.remark || null, b.source || 'SELF'],
  );
  return result.insertId;
}

/** 按 30 分钟切片写入时隙占位；唯一索引冲突即并发抢占 */
async function insertSlots(conn, resourceId, startAt, endAt, bookingId, granularityMinutes = 30) {
  const values = [];
  const stepMs = granularityMinutes * 60 * 1000;
  for (let t = new Date(startAt).getTime(); t < new Date(endAt).getTime(); t += stepMs) {
    values.push([resourceId, new Date(t), bookingId]);
  }
  if (values.length === 0) return 0;
  await conn.query('INSERT INTO booking_slots (resource_id, slot_start, booking_id) VALUES ?', [values]);
  return values.length;
}

async function deleteSlots(conn, bookingId) {
  await conn.query('DELETE FROM booking_slots WHERE booking_id = ?', [bookingId]);
}

async function findBookingById(id, conn = getPool()) {
  const [rows] = await conn.query(
    `SELECT b.id, b.booking_no AS bookingNo, b.user_id AS userId, b.resource_id AS resourceId,
            b.start_at AS startAt, b.end_at AS endAt, b.headcount, b.remark, b.status, b.source,
            b.cancelled_at AS cancelledAt, b.checked_in_at AS checkedInAt,
            b.finished_at AS finishedAt, b.no_show_at AS noShowAt, b.created_at AS createdAt,
            r.name AS resourceName, r.building
       FROM bookings b JOIN resources r ON r.id = b.resource_id
      WHERE b.id = ? LIMIT 1`,
    [id],
  );
  return rows[0] || null;
}

async function listBookings({ userId, status, from, to, limit, offset }) {
  const where = ['b.user_id = ?'];
  const params = [userId];
  if (status) {
    where.push('b.status = ?');
    params.push(status);
  }
  if (from) {
    where.push('b.start_at >= ?');
    params.push(from);
  }
  if (to) {
    where.push('b.start_at < ?');
    params.push(to);
  }
  const whereSql = where.join(' AND ');
  const [rows] = await getPool().query(
    `SELECT b.id, b.booking_no AS bookingNo, b.resource_id AS resourceId, b.start_at AS startAt,
            b.end_at AS endAt, b.headcount, b.remark, b.status, b.created_at AS createdAt,
            r.name AS resourceName, r.building
       FROM bookings b JOIN resources r ON r.id = b.resource_id
      WHERE ${whereSql}
      ORDER BY b.start_at DESC, b.id DESC
      LIMIT ? OFFSET ?`,
    [...params, limit, offset],
  );
  const [[{ total }]] = await getPool().query(
    `SELECT COUNT(*) AS total FROM bookings b WHERE ${whereSql}`,
    params,
  );
  return { rows, total };
}

async function updateStatus(conn, id, fields) {
  const sets = [];
  const params = [];
  for (const [k, v] of Object.entries(fields)) {
    sets.push(`${k} = ?`);
    params.push(v);
  }
  params.push(id);
  const [result] = await conn.query(`UPDATE bookings SET ${sets.join(', ')} WHERE id = ?`, params);
  return result.affectedRows;
}

/** 超时未签到候选：PENDING 且 start_at + NO_SHOW_MINUTES < now */
async function findNoShowCandidates(now, noShowMinutes, limit = 200, conn = getPool()) {
  const [rows] = await conn.query(
    `SELECT id, user_id AS userId, booking_no AS bookingNo
       FROM bookings
      WHERE status = 'PENDING' AND DATE_ADD(start_at, INTERVAL ? MINUTE) < ?
      ORDER BY start_at ASC LIMIT ?`,
    [noShowMinutes, now, limit],
  );
  return rows;
}

async function countNoShowInDays(userId, days, now, conn = getPool()) {
  const [[{ n }]] = await conn.query(
    `SELECT COUNT(*) AS n FROM bookings
      WHERE user_id = ? AND status = 'NO_SHOW' AND no_show_at > DATE_SUB(?, INTERVAL ? DAY)`,
    [userId, now, days],
  );
  return n;
}

async function addCreditRecord(conn, { userId, bookingId, delta, balanceAfter, reason, remark }) {
  await conn.query(
    `INSERT INTO credit_records (user_id, booking_id, delta, balance_after, reason, remark)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [userId, bookingId, delta, balanceAfter, reason, remark || null],
  );
}

async function setCreditScore(conn, userId, score) {
  await conn.query('UPDATE users SET credit_score = ? WHERE id = ?', [score, userId]);
}

async function addSuspension(conn, { userId, bookingId, startAt, endAt, remark }) {
  await conn.query(
    `INSERT INTO suspensions (user_id, booking_id, start_at, end_at, status, remark)
     VALUES (?, ?, ?, ?, 'ACTIVE', ?)`,
    [userId, bookingId, startAt, endAt, remark || null],
  );
}

async function addNotification(conn, { userId, type, title, content, payload }) {
  await conn.query(
    `INSERT INTO notifications (user_id, notify_type, title, content, payload)
     VALUES (?, ?, ?, ?, ?)`,
    [userId, type, title, content || null, payload ? JSON.stringify(payload) : null],
  );
}

async function addOperationLog(conn, { actorId, actorRole, actorName, actionType, targetType, targetId, before, after, ip }) {
  await conn.query(
    `INSERT INTO operation_logs
       (actor_id, actor_role, actor_name, action_type, target_type, target_id, before_json, after_json, ip)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      actorId || null,
      actorRole,
      actorName || null,
      actionType,
      targetType,
      targetId ? String(targetId) : null,
      before ? JSON.stringify(before) : null,
      after ? JSON.stringify(after) : null,
      ip || null,
    ],
  );
}

module.exports = {
  ACTIVE_STATUSES,
  findUser,
  findResource,
  listMaintenanceWindows,
  listOverlapping,
  listNeighbors,
  findActiveSuspension,
  insertBooking,
  insertSlots,
  deleteSlots,
  findBookingById,
  listBookings,
  updateStatus,
  findNoShowCandidates,
  countNoShowInDays,
  addCreditRecord,
  setCreditScore,
  addSuspension,
  addNotification,
  addOperationLog,
};
