const { getPool } = require('../../db/pool');
const { AppError } = require('../../lib/errors');
const { toApiTime } = require('../../lib/time');
const parser = require('./parser');
const availability = require('../availability/service');

/**
 * AI 找位（S-01 自然语言入口）。
 * 当前使用规则解析；接入大模型时只替换 parseQuery，返回结构与接口不变。
 * 模型不可用 / 超时 2 秒时自动退回规则解析（见 docs/ai-log.md）。
 */
async function findSlot(userId, text) {
  if (!text || !String(text).trim()) {
    throw AppError.validation([{ path: 'query', message: '请输入想找的场地描述' }]);
  }
  const parsed = parser.parseQuery(text);

  const overview = await availability.getAvailability({
    date: parsed.date,
    venue_type: parsed.venue_type || undefined,
    building: parsed.building || undefined,
    headcount: parsed.headcount || undefined,
  });

  const candidate = overview.venues[0] || null;
  let slots = [];
  if (candidate) {
    const detail = await availability.getAvailability({ date: parsed.date, resource_id: String(candidate.id) });
    slots = detail.slots || [];
    if (parsed.start) {
      slots = slots.filter((s) => s.start >= parsed.start && s.start < (parsed.end || '24:00'));
    }
    slots = slots.filter((s) => s.state === 'FREE').slice(0, 12);
  }

  const [ins] = await getPool().query(
    `INSERT INTO ai_find_sessions (user_id, raw_query, parsed) VALUES (?, ?, ?)`,
    [userId, String(text).slice(0, 200), JSON.stringify(parsed)],
  );

  return {
    session_id: ins.insertId,
    query: String(text),
    parsed: {
      date: parsed.date,
      start: parsed.start,
      end: parsed.end,
      headcount: parsed.headcount,
      venue_type: parsed.venue_type,
      building: parsed.building,
    },
    venues: overview.venues.slice(0, 5),
    selected_venue: candidate,
    free_slots: slots,
  };
}

async function listSessions(userId, query = {}) {
  const page = Math.max(1, Number(query.page) || 1);
  const pageSize = Math.min(50, Math.max(1, Number(query.page_size) || 20));
  const [rows] = await getPool().query(
    `SELECT id, raw_query AS query, parsed, created_at AS createdAt
       FROM ai_find_sessions WHERE user_id = ? AND deleted_at IS NULL
      ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?`,
    [userId, pageSize, (page - 1) * pageSize],
  );
  return {
    items: rows.map((r) => ({
      id: r.id,
      query: r.query,
      parsed: r.parsed,
      created_at: toApiTime(r.createdAt),
    })),
    page,
    page_size: pageSize,
  };
}

async function deleteSession(userId, id) {
  const [result] = await getPool().query(
    'UPDATE ai_find_sessions SET deleted_at = NOW() WHERE id = ? AND user_id = ? AND deleted_at IS NULL',
    [id, userId],
  );
  if (!result.affectedRows) throw AppError.notFound('AI 会话');
  return { deleted: true };
}

module.exports = { findSlot, listSessions, deleteSession };
