const { getPool } = require('../../db/pool');
const { AppError } = require('../../lib/errors');
const { toApiTime } = require('../../lib/time');
const parser = require('./parser');
const availability = require('../availability/service');
const { chatJSON } = require('../../lib/llm');
const { logger } = require('../../lib/logger');

const VENUE_TYPES = ['SEMINAR', 'STUDY', 'COURT', 'PIANO', 'OTHER'];

const SYSTEM_PROMPT = `你是校园空间预约助手的槽位解析器。只输出 JSON，不要解释。
字段：
- date: YYYY-MM-DD，用户说"明天"时按给定 today 推算
- start: HH:mm 或 null（用户没说几点就 null）
- end: HH:mm 或 null（用户没说用多久就 null）
- headcount: 整数或 null
- venue_type: SEMINAR/STUDY/COURT/PIANO/OTHER 之一或 null
- building: 字符串或 null
规则：不要编造用户没给的信息；无法确定一律 null。`;

function normalizeLLM(parsed, today) {
  const out = {
    date: /^\d{4}-\d{2}-\d{2}$/.test(parsed.date || '') ? parsed.date : today,
    start: /^\d{2}:\d{2}$/.test(parsed.start || '') ? parsed.start : null,
    end: /^\d{2}:\d{2}$/.test(parsed.end || '') ? parsed.end : null,
    headcount: Number.isInteger(parsed.headcount) && parsed.headcount > 0 ? parsed.headcount : null,
    venue_type: VENUE_TYPES.includes(parsed.venue_type) ? parsed.venue_type : null,
    building: typeof parsed.building === 'string' && parsed.building ? parsed.building : null,
  };
  if (out.start && out.end && out.end <= out.start) out.end = null;
  return out;
}

function todayKey() {
  return new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10);
}

function addMinutes(hhmm, minutes) {
  const [h, m] = hhmm.split(':').map(Number);
  const total = Math.min(23 * 60 + 30, h * 60 + m + minutes);
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

/** 给候选场地生成一句理由（确定性生成，不让模型参与"算不算"） */
function reasonFor(venue, freeCount, parsed) {
  const parts = [];
  if (parsed.venue_type) {
    const label = { SEMINAR: '研讨室', STUDY: '自习区', COURT: '球场', PIANO: '琴房', OTHER: '场地' }[parsed.venue_type];
    if (label) parts.push(`符合「${label}」需求`);
  }
  if (parsed.headcount && venue.capacity) parts.push(`可容纳 ${venue.capacity} 人`);
  parts.push(`该时段有 ${freeCount} 个空档`);
  return parts.join('，');
}

function nextQuestion(parsed) {
  if (!parsed.start) return { field: 'start', question: '你几点开始用？', options: ['09:00', '14:00', '16:00', '19:00'] };
  if (!parsed.headcount) return { field: 'headcount', question: '几个人？', options: [1, 2, 4, 6] };
  if (!parsed.end) return { field: 'duration', question: '用多久？', options: [60, 120, 180] };
  return null;
}

async function loadSession(userId, sessionId) {
  const [rows] = await getPool().query(
    'SELECT id, parsed, source FROM ai_find_sessions WHERE id = ? AND user_id = ? AND deleted_at IS NULL LIMIT 1',
    [sessionId, userId],
  );
  return rows[0] || null;
}

/**
 * AI 找位（S-01）：
 * 1. LLM 解析槽位（无密钥/超时/解析失败 → 规则解析兜底）
 * 2. 缺开始时间或时长 → 返回追问，不猜
 * 3. 可用性一律走 SQL（availability），模型不碰数据
 * 4. 返回最多 3 个候选，每个带一句理由
 */
async function findSlot(userId, input = {}) {
  const query = String(input.query || '').trim();
  const today = todayKey();
  let parsed;
  let source = 'rule';
  let sessionId = null;

  if (input.sessionId) {
    const session = await loadSession(userId, Number(input.sessionId));
    if (!session) throw AppError.notFound('AI 会话');
    parsed = typeof session.parsed === 'string' ? JSON.parse(session.parsed) : session.parsed;
    sessionId = session.id;
    source = session.source || 'rule';
  } else {
    if (!query) throw AppError.validation([{ path: 'query', message: '请输入想找的场地描述' }]);

    const llm = await chatJSON({
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: `today=${today}\n用户说：${query}` },
      ],
    });
    if (llm.ok) {
      parsed = normalizeLLM(llm.parsed, today);
      source = 'llm';
    } else {
      parsed = parser.parseQuery(query);
      source = 'rule';
      logger.info({ reason: llm.reason }, 'ai fallback to rule parser');
    }

    const [ins] = await getPool().query(
      'INSERT INTO ai_find_sessions (user_id, raw_query, parsed, source) VALUES (?, ?, ?, ?)',
      [userId, query.slice(0, 200), JSON.stringify(parsed), source],
    );
    sessionId = ins.insertId;
  }

  // 合并追问回答
  if (input.start && /^\d{2}:\d{2}$/.test(input.start)) parsed.start = input.start;
  if (Number(input.headcount) > 0) parsed.headcount = Number(input.headcount);
  if (Number(input.durationMinutes) > 0) parsed.durationMinutes = Number(input.durationMinutes);
  if (parsed.start && parsed.durationMinutes && !parsed.end) {
    parsed.end = addMinutes(parsed.start, parsed.durationMinutes);
  }

  // 每轮都把槽位写回会话，避免下一次追问丢失已答信息
  await getPool().query('UPDATE ai_find_sessions SET parsed = ? WHERE id = ?', [
    JSON.stringify(parsed),
    sessionId,
  ]);

  // 按「时间 → 人数 → 时长」的顺序追问，缺什么问什么
  const next = nextQuestion(parsed);
  if (next) {
    return {
      session_id: sessionId,
      source,
      needs_followup: true,
      field: next.field,
      question: next.question,
      options: next.options,
      parsed,
    };
  }

  let overview;
  try {
    overview = await availability.getAvailability({
      date: parsed.date,
      venue_type: parsed.venue_type || undefined,
      building: parsed.building || undefined,
      headcount: parsed.headcount || undefined,
    });
  } catch (err) {
    if (err.code === 'NOT_FOUND') {
      return {
        session_id: sessionId,
        source,
        needs_followup: false,
        parsed,
        candidates: [],
        venues: [],
        message: '没有符合条件的场地，试试换个时间或场地类型',
      };
    }
    throw err;
  }

  const candidates = [];
  for (const venue of overview.venues.slice(0, 6)) {
    const detail = await availability.getAvailability({ date: parsed.date, resource_id: String(venue.id) });
    const slots = (detail.slots || []).filter(
      (s) => s.state === 'FREE' && s.start >= parsed.start && s.start < parsed.end,
    );
    if (!slots.length) continue;
    candidates.push({
      venue: {
        id: venue.id,
        name: venue.name,
        building: venue.building,
        venue_type: venue.venue_type,
        capacity: venue.capacity,
      },
      free_count: slots.length,
      slots: slots.slice(0, 6),
      reason: reasonFor(venue, slots.length, parsed),
    });
    if (candidates.length >= 3) break;
  }

  return {
    session_id: sessionId,
    source,
    needs_followup: false,
    parsed,
    candidates,
    venues: overview.venues.slice(0, 5),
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
    items: rows.map((r) => ({ id: r.id, query: r.query, parsed: r.parsed, created_at: toApiTime(r.createdAt) })),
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

module.exports = { findSlot, listSessions, deleteSession, normalizeLLM, addMinutes };
