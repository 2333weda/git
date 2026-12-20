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

  // 测试数据自包含：为今天起 7 天补齐场地 1 的 12:00—13:00 维护窗口，
  // 避免种子维护窗口过期后测试因日期变化而失败。
  const shifted = new Date(Date.now() + 8 * 3600 * 1000);
  for (let d = 0; d <= 6; d += 1) {
    const day = new Date(shifted.getTime() + d * 86400000).toISOString().slice(0, 10);
    await pool.query(
      "DELETE FROM maintenance_windows WHERE resource_id = 1 AND start_at >= ? AND start_at < ?",
      [`${day} 00:00:00`, `${day} 23:59:59`],
    );
    await pool.query(
      "INSERT INTO maintenance_windows (resource_id, start_at, end_at, reason) VALUES (1, ?, ?, '测试维护窗口')",
      [`${day} 12:00:00`, `${day} 13:00:00`],
    );
  }
}

module.exports = { resetTestData };
