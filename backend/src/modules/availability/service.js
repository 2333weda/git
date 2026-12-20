const { AppError } = require('../../lib/errors');
const { getPool } = require('../../db/pool');
const { loadRules } = require('../rule/service');
const venueRepo = require('../venue/repository');

const MINUTE = 60 * 1000;

function dayStart(dateStr) {
  const d = new Date(`${dateStr}T00:00:00+08:00`);
  if (Number.isNaN(d.getTime())) throw AppError.validation([{ path: 'date', message: '日期格式应为 YYYY-MM-DD' }]);
  return d;
}

function timeToMinutes(t) {
  const [h, m] = String(t).split(':').map(Number);
  return h * 60 + m;
}

/** 把时间格式化为 Asia/Shanghai 的 HH:mm */
function formatHM(date) {
  const shifted = new Date(new Date(date).getTime() + 8 * 3600 * 1000);
  const p = (n) => String(n).padStart(2, '0');
  return `${p(shifted.getUTCHours())}:${p(shifted.getUTCMinutes())}`;
}

/** 生成某场地某日的三态时隙 */
async function buildSlots(resource, dateStr, { occupied, maintenance, bufferBlocks }, granularity, now = new Date()) {
  const start = dayStart(dateStr);
  const open = new Date(start.getTime() + timeToMinutes(resource.openHour) * MINUTE);
  const close = new Date(start.getTime() + timeToMinutes(resource.closeHour) * MINUTE);
  const step = granularity * MINUTE;

  const occupiedSet = new Set(occupied.map((d) => new Date(d).getTime()));
  const nowMs = new Date(now).getTime();
  const slots = [];

  for (let t = open.getTime(); t < close.getTime(); t += step) {
    const s = new Date(t);
    const e = new Date(t + step);
    let state = 'FREE';
    if (t < nowMs) {
      // 当天的时隙一旦开始时间已过，就不可再约（真实下单也会被拒绝），前端显示为“已过”
      state = 'PAST';
    } else if (occupiedSet.has(t)) {
      state = 'FULL';
    } else if (
      maintenance.some((w) => s < new Date(w.endAt) && e > new Date(w.startAt))
    ) {
      state = 'MAINTENANCE';
    } else if (
      (bufferBlocks || []).some((b) => s < new Date(b.blockEnd) && e > new Date(b.blockStart))
    ) {
      // 与已有预约间隔不足 20 分钟的时隙按不可约处理（C-06）
      state = 'FULL';
    }
    slots.push({ start: formatHM(s), end: formatHM(e), state });
  }
  return slots;
}

/** S-01 空档查询：返回场地与当日时隙三态 */
async function getAvailability(query, now = new Date()) {
  const rules = await loadRules();
  const dateStr = query.date || new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10);
  const day = dayStart(dateStr);
  const nextDay = new Date(day.getTime() + 24 * 3600 * 1000);

  const resources = query.resource_id
    ? [await venueRepo.findVenue(Number(query.resource_id))].filter(Boolean)
    : await venueRepo.listVenues({
        building: query.building,
        venueType: query.venue_type,
        capacityMin: query.headcount,
      });
  if (resources.length === 0) throw AppError.notFound('场地');

  const pool = getPool();
  const ids = resources.map((r) => r.id);
  const [occupiedRows] = await pool.query(
    `SELECT resource_id AS resourceId, slot_start AS slotStart FROM booking_slots
      WHERE resource_id IN (?) AND slot_start >= ? AND slot_start < ?`,
    [ids, day, nextDay],
  );
  const [bufferRows] = await pool.query(
    `SELECT resource_id AS resourceId, start_at AS startAt, end_at AS endAt FROM bookings
      WHERE resource_id IN (?) AND status IN ('PENDING','CHECKED_IN')
        AND start_at < ? AND end_at > ?`,
    [ids, nextDay, day],
  );
  const [maintenanceRows] = await pool.query(
    `SELECT resource_id AS resourceId, start_at AS startAt, end_at AS endAt FROM maintenance_windows
      WHERE resource_id IN (?) AND start_at < ? AND end_at > ?`,
    [ids, nextDay, day],
  );

  const byResource = new Map(resources.map((r) => [r.id, { occupied: [], maintenance: [], bufferBlocks: [] }]));
  for (const row of occupiedRows) byResource.get(row.resourceId)?.occupied.push(row.slotStart);
  for (const row of maintenanceRows) byResource.get(row.resourceId)?.maintenance.push(row);
  for (const row of bufferRows) {
    const start = new Date(row.startAt);
    const end = new Date(row.endAt);
    byResource.get(row.resourceId)?.bufferBlocks.push({
      blockStart: new Date(start.getTime() - 20 * 60 * 1000),
      blockEnd: new Date(end.getTime() + 20 * 60 * 1000),
    });
  }

  const venues = [];
  let detailSlots = null;
  for (const resource of resources) {
    const ctx = byResource.get(resource.id);
    const slots = await buildSlots(resource, dateStr, ctx, rules.MIN_SLOT_MINUTES, now);
    const freeCount = slots.filter((s) => s.state === 'FREE').length;
    venues.push({
      id: resource.id,
      name: resource.name,
      building: resource.building,
      venue_type: resource.venueType,
      capacity: resource.capacity,
      free_count: freeCount,
    });
    if (query.resource_id) detailSlots = slots;
  }

  return { date: dateStr, slots: detailSlots, venues };
}

module.exports = { getAvailability, formatHM, dayStart };
