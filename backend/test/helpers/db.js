const { getPool } = require('../../src/db/pool');

/** 清空测试数据，恢复固定种子状态（只用于本地测试库） */
async function resetTestData() {
  const pool = getPool();
  await pool.query('DELETE FROM operation_logs');
  await pool.query('DELETE FROM appeals');
  await pool.query('DELETE FROM checkins');
  await pool.query('DELETE FROM booking_slots');
  await pool.query('DELETE FROM bookings');
  await pool.query('DELETE FROM credit_records');
  await pool.query('DELETE FROM suspensions');
  await pool.query('DELETE FROM notifications');
  await pool.query('DELETE FROM approval_requests');
  await pool.query('DELETE FROM export_jobs');
  await pool.query('DELETE FROM ai_find_sessions');
  await pool.query('UPDATE users SET credit_score = 100 WHERE id IN (1,2)');
}

module.exports = { resetTestData };
