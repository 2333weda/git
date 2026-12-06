const { getPool } = require('../../db/pool');

async function listNoShowBookings({ from, to, resourceIds }) {
  const where = ["b.status = 'NO_SHOW'", 'b.start_at >= ?', 'b.start_at < ?'];
  const params = [from, to];
  if (resourceIds && resourceIds.length) {
    where.push('b.resource_id IN (?)');
    params.push(resourceIds);
  }
  const [rows] = await getPool().query(
    `SELECT b.id, b.booking_no AS bookingNo, b.user_id AS userId, b.resource_id AS resourceId,
            b.start_at AS startAt, b.no_show_at AS noShowAt,
            u.name AS userName, u.phone, r.name AS resourceName
       FROM bookings b
       JOIN users u ON u.id = b.user_id
       JOIN resources r ON r.id = b.resource_id
      WHERE ${where.join(' AND ')}
      ORDER BY b.start_at DESC LIMIT 500`,
    params,
  );
  return rows;
}

async function countNoShowByUser(userIds, since) {
  if (!userIds.length) return new Map();
  const [rows] = await getPool().query(
    `SELECT user_id AS userId, COUNT(*) AS n FROM bookings
      WHERE status = 'NO_SHOW' AND no_show_at > ? AND user_id IN (?)
      GROUP BY user_id`,
    [since, userIds],
  );
  return new Map(rows.map((r) => [r.userId, r.n]));
}

async function activeSuspensions(since, userIds) {
  if (!userIds.length) return new Map();
  const [rows] = await getPool().query(
    `SELECT user_id AS userId, MAX(end_at) AS until FROM suspensions
      WHERE status = 'ACTIVE' AND end_at > ? AND user_id IN (?)
      GROUP BY user_id`,
    [since, userIds],
  );
  return new Map(rows.map((r) => [r.userId, r.until]));
}

async function occupiedSlots({ from, to, resourceIds }) {
  const where = ['slot_start >= ?', 'slot_start < ?'];
  const params = [from, to];
  if (resourceIds && resourceIds.length) {
    where.push('resource_id IN (?)');
    params.push(resourceIds);
  }
  const [rows] = await getPool().query(
    `SELECT DATE(slot_start) AS d, resource_id AS resourceId, COUNT(*) AS n
       FROM booking_slots WHERE ${where.join(' AND ')}
      GROUP BY DATE(slot_start), resource_id`,
    params,
  );
  return rows;
}

async function maintenanceWindows({ from, to, resourceIds }) {
  const where = ['start_at < ?', 'end_at > ?'];
  const params = [to, from];
  if (resourceIds && resourceIds.length) {
    where.push('resource_id IN (?)');
    params.push(resourceIds);
  }
  const [rows] = await getPool().query(
    `SELECT resource_id AS resourceId, start_at AS startAt, end_at AS endAt
       FROM maintenance_windows WHERE ${where.join(' AND ')}`,
    params,
  );
  return rows;
}

async function listResources(resourceIds) {
  const where = resourceIds && resourceIds.length ? 'WHERE id IN (?)' : '';
  const params = resourceIds && resourceIds.length ? [resourceIds] : [];
  const [rows] = await getPool().query(
    `SELECT id, name, open_hour AS openHour, close_hour AS closeHour FROM resources ${where}`,
    params,
  );
  return rows;
}

async function createExport({ userId, type, fileKey, rowCount, expiresAt }) {
  const [result] = await getPool().query(
    `INSERT INTO export_jobs (user_id, export_type, file_key, row_count, expires_at)
     VALUES (?, ?, ?, ?, ?)`,
    [userId, type, fileKey, rowCount, expiresAt],
  );
  return result.insertId;
}

async function findExport(id) {
  const [rows] = await getPool().query(
    `SELECT id, user_id AS userId, export_type AS exportType, file_key AS fileKey,
            row_count AS rowCount, expires_at AS expiresAt, downloaded_at AS downloadedAt
       FROM export_jobs WHERE id = ? LIMIT 1`,
    [id],
  );
  return rows[0] || null;
}

async function markDownloaded(id) {
  await getPool().query('UPDATE export_jobs SET downloaded_at = NOW() WHERE id = ?', [id]);
}

async function listLogs({ from, to, actorId, actionType, targetId, managerResourceIds, limit, offset }) {
  const where = ['created_at >= ?', 'created_at < ?'];
  const params = [from, to];
  if (actorId) {
    where.push('actor_id = ?');
    params.push(actorId);
  }
  if (actionType) {
    where.push('action_type = ?');
    params.push(actionType);
  }
  if (targetId) {
    where.push('target_id = ?');
    params.push(String(targetId));
  }
  if (managerResourceIds) {
    where.push(
      `(actor_id = ? OR (target_type = 'BOOKING' AND target_id IN
         (SELECT CAST(id AS CHAR) FROM bookings WHERE resource_id IN (?) )
       ))`,
    );
    params.push(actorId || -1, managerResourceIds);
  }
  const whereSql = where.join(' AND ');
  const [rows] = await getPool().query(
    `SELECT id, actor_id AS actorId, actor_role AS actorRole, actor_name AS actorName,
            action_type AS actionType, target_type AS targetType, target_id AS targetId,
            before_json AS beforeJson, after_json AS afterJson, ip, created_at AS createdAt
       FROM operation_logs WHERE ${whereSql}
      ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?`,
    [...params, limit, offset],
  );
  const [[{ total }]] = await getPool().query(
    `SELECT COUNT(*) AS total FROM operation_logs WHERE ${whereSql}`,
    params,
  );
  return { rows, total };
}

module.exports = {
  listNoShowBookings,
  countNoShowByUser,
  activeSuspensions,
  occupiedSlots,
  maintenanceWindows,
  listResources,
  createExport,
  findExport,
  markDownloaded,
  listLogs,
};
