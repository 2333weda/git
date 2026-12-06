const { getPool } = require('../../db/pool');
const { toApiTime } = require('../../lib/time');
const { AppError } = require('../../lib/errors');
const repo = require('../stats/repository');

const DAY_MS = 24 * 3600 * 1000;

async function managerResourceIds(actor) {
  if (actor.role !== 'MANAGER') return null;
  const [rows] = await getPool().query(
    'SELECT resource_id AS resourceId FROM resource_managers WHERE user_id = ?',
    [actor.id],
  );
  return rows.map((r) => r.resourceId);
}

/** M-06 操作日志：只读，按角色注入数据范围 */
async function list(actor, query = {}) {
  const to = query.to ? new Date(`${query.to}T00:00:00+08:00`) : new Date();
  const from = query.from
    ? new Date(`${query.from}T00:00:00+08:00`)
    : new Date(to.getTime() - 30 * DAY_MS);
  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) {
    throw AppError.validation([{ path: 'from/to', message: '日期格式应为 YYYY-MM-DD' }]);
  }

  const page = Math.max(1, Number(query.page) || 1);
  const pageSize = Math.min(100, Math.max(1, Number(query.page_size) || 20));
  const { rows, total } = await repo.listLogs({
    from,
    to,
    actorId: query.actor_id ? Number(query.actor_id) : null,
    actionType: query.action_type,
    targetId: query.target_id,
    managerResourceIds: await managerResourceIds(actor),
    limit: pageSize,
    offset: (page - 1) * pageSize,
  });

  return {
    items: rows.map((r) => ({
      id: r.id,
      actor_id: r.actorId,
      actor_role: r.actorRole,
      actor_name: r.actorName,
      action: r.actionType,
      target_type: r.targetType,
      target_id: r.targetId,
      before: r.beforeJson,
      after: r.afterJson,
      ip: r.ip,
      created_at: toApiTime(r.createdAt),
    })),
    page,
    page_size: pageSize,
    total,
  };
}

module.exports = { list };
