const { getPool } = require('../../db/pool');

async function listCreditRecords(userId, { limit = 20, offset = 0 } = {}) {
  const [rows] = await getPool().query(
    `SELECT id, booking_id AS bookingId, delta, balance_after AS balanceAfter,
            reason, remark, created_at AS createdAt
       FROM credit_records WHERE user_id = ?
      ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?`,
    [userId, limit, offset],
  );
  const [[{ total }]] = await getPool().query(
    'SELECT COUNT(*) AS total FROM credit_records WHERE user_id = ?',
    [userId],
  );
  return { rows, total };
}

module.exports = { listCreditRecords };
