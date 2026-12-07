const { getPool } = require('../../db/pool');

async function insertRequest({ applicantId, resourceId, startAt, endAt, requestType, reason }) {
  const [result] = await getPool().query(
    `INSERT INTO approval_requests (applicant_id, resource_id, start_at, end_at, request_type, reason)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [applicantId, resourceId || null, startAt, endAt, requestType, reason],
  );
  return result.insertId;
}

async function findById(id) {
  const [rows] = await getPool().query(
    `SELECT a.id, a.applicant_id AS applicantId, a.resource_id AS resourceId, a.start_at AS startAt,
            a.end_at AS endAt, a.request_type AS requestType, a.reason, a.status,
            a.reviewer_id AS reviewerId, a.review_note AS reviewNote, a.reviewed_at AS reviewedAt,
            a.booking_id AS bookingId, a.created_at AS createdAt, u.name AS applicantName
       FROM approval_requests a JOIN users u ON u.id = a.applicant_id
      WHERE a.id = ? LIMIT 1`,
    [id],
  );
  return rows[0] || null;
}

async function listForAdmin(actor, { status } = {}) {
  const where = [];
  const params = [];
  if (status) {
    where.push('a.status = ?');
    params.push(status);
  }
  if (actor.role === 'MANAGER') {
    where.push('a.resource_id IN (SELECT resource_id FROM resource_managers WHERE user_id = ?)');
    params.push(actor.id);
    where.push("a.request_type <> 'CROSS_VENUE'");
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const [rows] = await getPool().query(
    `SELECT a.id, a.applicant_id AS applicantId, a.resource_id AS resourceId, a.start_at AS startAt,
            a.end_at AS endAt, a.request_type AS requestType, a.reason, a.status,
            a.created_at AS createdAt, u.name AS applicantName, r.name AS resourceName
       FROM approval_requests a
       JOIN users u ON u.id = a.applicant_id
       LEFT JOIN resources r ON r.id = a.resource_id
      ${whereSql}
      ORDER BY a.created_at DESC, a.id DESC LIMIT 200`,
    params,
  );
  return rows;
}

async function updateStatus(conn, id, { status, reviewerId, note, bookingId }) {
  const [result] = await conn.query(
    `UPDATE approval_requests
        SET status = ?, reviewer_id = ?, review_note = ?, reviewed_at = NOW(), booking_id = ?
      WHERE id = ? AND status = 'PENDING'`,
    [status, reviewerId, note || null, bookingId || null, id],
  );
  return result.affectedRows;
}

async function listMine(userId) {
  const [rows] = await getPool().query(
    `SELECT a.id, a.resource_id AS resourceId, r.name AS resourceName,
            a.start_at AS startAt, a.end_at AS endAt, a.request_type AS requestType,
            a.reason, a.status, a.review_note AS reviewNote, a.reviewed_at AS reviewedAt,
            a.booking_id AS bookingId, a.created_at AS createdAt
       FROM approval_requests a
       LEFT JOIN resources r ON r.id = a.resource_id
      WHERE a.applicant_id = ?
      ORDER BY a.created_at DESC, a.id DESC LIMIT 50`,
    [userId],
  );
  return rows;
}

module.exports = { insertRequest, findById, listForAdmin, updateStatus, listMine };
