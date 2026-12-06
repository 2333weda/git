const fs = require('node:fs/promises');
const path = require('node:path');
const { AppError } = require('../../lib/errors');
const { toApiTime, toDateKey } = require('../../lib/time');
const repo = require('./repository');
const { loadRules } = require('../rule/service');

const EXPORT_DIR = path.join(__dirname, '..', '..', '..', 'var', 'exports');
const DAY_MS = 24 * 3600 * 1000;
const MAX_RANGE_DAYS = 90;

function maskName(name) {
  if (!name) return '';
  return name.length <= 1 ? name : `${name[0]}*`;
}

function maskPhone(phone) {
  if (!phone) return '';
  if (phone.length < 7) return phone;
  return `${phone.slice(0, 3)}****${phone.slice(-4)}`;
}

function parseRange(query) {
  const to = query.to ? new Date(`${query.to}T00:00:00+08:00`) : new Date();
  const from = query.from
    ? new Date(`${query.from}T00:00:00+08:00`)
    : new Date(to.getTime() - 7 * DAY_MS);
  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) {
    throw AppError.validation([{ path: 'from/to', message: '日期格式应为 YYYY-MM-DD' }]);
  }
  if (to <= from) throw AppError.validation([{ path: 'to', message: '结束日期须晚于开始日期' }]);
  const days = (to - from) / DAY_MS;
  if (days > MAX_RANGE_DAYS) {
    throw AppError.validation([{ path: 'from', message: `查询范围不超过 ${MAX_RANGE_DAYS} 天` }]);
  }
  return { from, to };
}

async function managerResourceIds(actor) {
  if (actor.role !== 'MANAGER') return null;
  const { getPool } = require('../../db/pool');
  const [rows] = await getPool().query(
    'SELECT resource_id AS resourceId FROM resource_managers WHERE user_id = ?',
    [actor.id],
  );
  return rows.map((r) => r.resourceId);
}

/** M-04 爽约名单（姓名脱敏、手机号后四位） */
async function listNoShows(actor, query = {}) {
  const { from, to } = parseRange(query);
  const bound = await managerResourceIds(actor);
  let resourceIds = bound;
  if (query.resource_id) {
    const rid = Number(query.resource_id);
    if (bound && !bound.includes(rid)) throw new AppError('SCOPE_DENIED');
    resourceIds = [rid];
  }

  const rows = await repo.listNoShowBookings({ from, to, resourceIds });
  const userIds = [...new Set(rows.map((r) => r.userId))];
  const counts = await repo.countNoShowByUser(userIds, new Date(Date.now() - 90 * DAY_MS));
  const suspensions = await repo.activeSuspensions(new Date(), userIds);

  const items = rows.map((r) => {
    const suspendedUntil = suspensions.get(r.userId) || null;
    if (query.suspended_only === 'true' && !suspendedUntil) return null;
    return {
      booking_id: r.id,
      booking_no: r.bookingNo,
      user_id: r.userId,
      name: maskName(r.userName),
      phone: maskPhone(r.phone),
      resource_id: r.resourceId,
      resource_name: r.resourceName,
      start_at: toApiTime(r.startAt),
      no_show_at: r.noShowAt ? toApiTime(r.noShowAt) : null,
      no_show_count_90d: counts.get(r.userId) || 0,
      suspended_until: suspendedUntil ? toApiTime(suspendedUntil) : null,
    };
  }).filter(Boolean);

  return { items, total: items.length, from: query.from || null, to: query.to || null };
}

/** M-05 利用率 = 已占用时隙数 ÷ 可约时隙数（分母已剔除维护窗口） */
async function utilization(actor, query = {}) {
  const { from, to } = parseRange(query);
  const bound = await managerResourceIds(actor);
  let resourceIds = bound;
  if (query.resource_id) {
    const rid = Number(query.resource_id);
    if (bound && !bound.includes(rid)) throw new AppError('SCOPE_DENIED');
    resourceIds = [rid];
  }

  const [resources, occupied, maintenances] = await Promise.all([
    repo.listResources(resourceIds),
    repo.occupiedSlots({ from, to, resourceIds }),
    repo.maintenanceWindows({ from, to, resourceIds }),
  ]);

  const occupiedMap = new Map(occupied.map((r) => [`${toDateKey(r.d)}|${r.resourceId}`, r.n]));
  const days = Math.round((to - from) / DAY_MS);
  const items = [];

  for (let i = 0; i < days; i += 1) {
    const dayStart = new Date(from.getTime() + i * DAY_MS);
    const dayEnd = new Date(dayStart.getTime() + DAY_MS);
    const key = toDateKey(dayStart);
    for (const resource of resources) {
      const slotMinutes = 30;
      const openMin = Number(String(resource.openHour).split(':')[0]) * 60 + Number(String(resource.openHour).split(':')[1]);
      const closeMin = Number(String(resource.closeHour).split(':')[0]) * 60 + Number(String(resource.closeHour).split(':')[1]);
      const totalSlots = Math.max(0, Math.floor((closeMin - openMin) / slotMinutes));
      const maintSlots = maintenances
        .filter((m) => m.resourceId === resource.id)
        .reduce((sum, m) => {
          const s = Math.max(new Date(m.startAt).getTime(), dayStart.getTime());
          const e = Math.min(new Date(m.endAt).getTime(), dayEnd.getTime());
          return sum + Math.max(0, Math.ceil((e - s) / (slotMinutes * 60000)));
        }, 0);
      const available = Math.max(0, totalSlots - maintSlots);
      const used = occupiedMap.get(`${key}|${resource.id}`) || 0;
      items.push({
        date: key,
        resource_id: resource.id,
        resource_name: resource.name,
        occupied_slots: used,
        available_slots: available,
        rate: available > 0 ? Number((used / available).toFixed(3)) : 0,
      });
    }
  }

  return {
    items,
    definition: '利用率 = 已占用时隙数 ÷ 可约时隙数（分母已剔除维护窗口）',
    cached_at: toApiTime(new Date()),
  };
}

function toCsv(headers, rows) {
  const escape = (v) => {
    const s = v === null || v === undefined ? '' : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [headers.join(','), ...rows.map((r) => r.map(escape).join(','))].join('\n');
}

async function createExport(actor, type, params) {
  await fs.mkdir(EXPORT_DIR, { recursive: true });
  let csv = '';
  let rowCount = 0;

  if (type === 'NO_SHOW') {
    const data = await listNoShows(actor, params);
    rowCount = data.items.length;
    csv = toCsv(
      ['预约号', '姓名', '手机号', '场地', '开始时间', '爽约时间', '90天爽约次数', '停权截止'],
      data.items.map((i) => [
        i.booking_no, i.name, i.phone, i.resource_name, i.start_at, i.no_show_at,
        i.no_show_count_90d, i.suspended_until || '',
      ]),
    );
  } else if (type === 'UTILIZATION') {
    const data = await utilization(actor, params);
    rowCount = data.items.length;
    csv = toCsv(
      ['日期', '场地ID', '场地', '已占时隙', '可约时隙', '利用率'],
      data.items.map((i) => [i.date, i.resource_id, i.resource_name, i.occupied_slots, i.available_slots, i.rate]),
    );
  } else {
    throw AppError.validation([{ path: 'type', message: 'type 须为 NO_SHOW 或 UTILIZATION' }]);
  }

  const expiresAt = new Date(Date.now() + 24 * 3600 * 1000);
  const fileName = `${type.toLowerCase()}-${Date.now()}.csv`;
  const filePath = path.join(EXPORT_DIR, fileName);
  await fs.writeFile(filePath, '\uFEFF' + csv, 'utf8');
  const id = await repo.createExport({
    userId: actor.id,
    type,
    fileKey: fileName,
    rowCount,
    expiresAt,
  });

  return {
    job_id: id,
    expires_at: toApiTime(expiresAt),
    download_url: `/api/v1/admin/exports/${id}/download`,
    row_count: rowCount,
  };
}

async function downloadExport(actor, id) {
  const job = await repo.findExport(id);
  if (!job) throw AppError.notFound('导出任务');
  if (job.userId !== actor.id && actor.role !== 'COLLEGE_ADMIN') throw new AppError('DATA_FORBIDDEN');
  if (new Date(job.expiresAt) <= new Date()) throw new AppError('STATE_INVALID', '导出文件已过期');
  const filePath = path.join(EXPORT_DIR, path.basename(job.fileKey));
  let csv;
  try {
    csv = await fs.readFile(filePath, 'utf8');
  } catch {
    throw AppError.notFound('导出文件');
  }
  await repo.markDownloaded(id);
  return { filename: job.fileKey, csv };
}

module.exports = { listNoShows, utilization, createExport, downloadExport, maskName, maskPhone };
