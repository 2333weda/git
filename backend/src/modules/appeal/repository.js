const { getPool } = require('../../db/pool');

async function insertAppeal({ bookingId, userId, content, images }) {
  const [result] = await getPool().query(
    `INSERT INTO appeals (booking_id, user_id, content, images) VALUES (?, ?, ?, ?)`,
    [bookingId, userId, content, images && images.length ? JSON.stringify(images) : null],
  );
  return result.insertId;
}

async function findByBooking(bookingId) {
  const [rows] = await getPool().query(
    'SELECT id FROM appeals WHERE booking_id = ? LIMIT 1',
    [bookingId],
  );
  return rows[0] || null;
}

async function findById(id) {
  const [rows] = await getPool().query(
    `SELECT a.id, a.booking_id AS bookingId, a.user_id AS userId, a.content, a.images,
            a.status, a.reviewer_id AS reviewerId, a.review_note AS reviewNote,
            a.reviewed_at AS reviewedAt, a.created_at AS createdAt,
            b.status AS bookingStatus, b.resource_id AS resourceId, b.booking_no AS bookingNo
       FROM appeals a JOIN bookings b ON b.id = a.booking_id
      WHERE a.id = ? LIMIT 1`,
    [id],
  );
  return rows[0] || null;
}

async function listMine(userId, { limit = 20, offset = 0 } = {}) {
  const [rows] = await getPool().query(
    `SELECT a.id, a.booking_id AS bookingId, a.content, a.status, a.review_note AS reviewNote,
            a.reviewed_at AS reviewedAt, a.created_at AS createdAt, b.booking_no AS bookingNo
       FROM appeals a JOIN bookings b ON b.id = a.booking_id
      WHERE a.user_id = ? ORDER BY a.created_at DESC, a.id DESC LIMIT ? OFFSET ?`,
    [userId, limit, offset],
  );
  const [[{ total }]] = await getPool().query(
    'SELECT COUNT(*) AS total FROM appeals WHERE user_id = ?',
    [userId],
  );
  return { rows, total };
}

/** 管理端列表：MANAGER 只看绑定场地 */
async function listForAdmin(actor, { status, limit = 20, offset = 0 } = {}) {
  const where = [];
  const params = [];
  if (status) {
    where.push('a.status = ?');
    params.push(status);
  }
  if (actor.role === 'MANAGER') {
    where.push('b.resource_id IN (SELECT resource_id FROM resource_managers WHERE user_id = ?)');
    params.push(actor.id);
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const [rows] = await getPool().query(
    `SELECT a.id, a.booking_id AS bookingId, a.user_id AS userId, a.status, a.content, a.images,
            a.created_at AS createdAt, b.booking_no AS bookingNo, r.name AS resourceName
       FROM appeals a
       JOIN bookings b ON b.id = a.booking_id
       JOIN resources r ON r.id = b.resource_id
      ${whereSql}
      ORDER BY a.created_at DESC, a.id DESC LIMIT ? OFFSET ?`,
    [...params, limit, offset],
  );
  return rows;
}

async function updateStatus(conn, id, { status, reviewerId, note }) {
  const [result] = await conn.query(
    `UPDATE appeals SET status = ?, reviewer_id = ?, review_note = ?, reviewed_at = NOW()
      WHERE id = ? AND status = 'PENDING_REVIEW'`,
    [status, reviewerId, note || null, id],
  );
  return result.affectedRows;
}

module.exports = { insertAppeal, findByBooking, findById, listMine, listForAdmin, updateStatus };
