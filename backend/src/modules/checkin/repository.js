const { getPool } = require('../../db/pool');

/** 条件更新：只有仍处于 PENDING 才能签到，避免并发重复签到 */
async function markCheckedIn(conn, bookingId, at) {
  const [result] = await conn.query(
    `UPDATE bookings SET status = 'CHECKED_IN', checked_in_at = ?
      WHERE id = ? AND status = 'PENDING'`,
    [at, bookingId],
  );
  return result.affectedRows;
}

async function insertCheckin(conn, { bookingId, method, operatorId, remark }) {
  await conn.query(
    `INSERT INTO checkins (booking_id, method, operator_id, remark) VALUES (?, ?, ?, ?)`,
    [bookingId, method, operatorId || null, remark || null],
  );
}

async function findCheckin(bookingId) {
  const [rows] = await getPool().query(
    'SELECT id, booking_id AS bookingId, method, operator_id AS operatorId, created_at AS createdAt FROM checkins WHERE booking_id = ? LIMIT 1',
    [bookingId],
  );
  return rows[0] || null;
}

/** 管理端数据范围：该资源是否绑定给此管理员 */
async function isManagerOf(userId, resourceId) {
  const [rows] = await getPool().query(
    'SELECT 1 FROM resource_managers WHERE user_id = ? AND resource_id = ? LIMIT 1',
    [userId, resourceId],
  );
  return rows.length > 0;
}

module.exports = { markCheckedIn, insertCheckin, findCheckin, isManagerOf };
