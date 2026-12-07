const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { ping, getPool } = require('../src/db/pool');
const { resetTestData } = require('./helpers/db');
const aiService = require('../src/modules/ai/service');

let dbUp = false;
let stub = null;
let stubHandler = null;
let stubPort = 0;

/** 启动一个假的 OpenAI 兼容服务，用来验证 LLM 接入路径 */
function startStub() {
  stub = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      const reply = stubHandler ? stubHandler(JSON.parse(body || '{}')) : { error: 'no handler' };
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(reply));
    });
  });
  return new Promise((resolve) => {
    stub.listen(0, '127.0.0.1', () => {
      stubPort = stub.address().port;
      resolve();
    });
  });
}

function llmReply(contentObj) {
  return { choices: [{ message: { content: JSON.stringify(contentObj) } }] };
}

before(async () => {
  try {
    await ping();
    dbUp = true;
    await resetTestData();
    await startStub();
  } catch {
    dbUp = false;
  }
});

after(async () => {
  if (dbUp) await resetTestData();
  if (stub) stub.close();
  delete process.env.LLM_API_KEY;
  delete process.env.LLM_BASE_URL;
});

function tomorrow() {
  const shifted = new Date(Date.now() + 8 * 3600 * 1000 + 86400000);
  return shifted.toISOString().slice(0, 10);
}

function useLLM(handler) {
  process.env.LLM_API_KEY = 'test-key';
  process.env.LLM_BASE_URL = `http://127.0.0.1:${stubPort}`;
  process.env.LLM_MODEL = 'stub-model';
  process.env.LLM_TIMEOUT_MS = '1500';
  stubHandler = handler;
}

function useNoLLM() {
  delete process.env.LLM_API_KEY;
}

test('未配置密钥时降级为规则解析，并返回 3 个以内候选', async (t) => {
  if (!dbUp) return t.skip('数据库不可用');
  await resetTestData();
  useNoLLM();
  const res = await aiService.findSlot(1, { query: '明天下午三点两人研讨室' });
  assert.equal(res.source, 'rule');
  assert.equal(res.needs_followup, false);
  assert.equal(res.parsed.start, '15:00');
  assert.ok(res.candidates.length >= 1 && res.candidates.length <= 3);
  assert.ok(res.candidates[0].reason.length > 0, '候选必须带理由');
  assert.ok(res.candidates[0].slots.every((s) => s.state === 'FREE'));
});

test('LLM 缺少时长时追问，补充后给出候选', async (t) => {
  if (!dbUp) return t.skip('数据库不可用');
  await resetTestData();
  useLLM(() => llmReply({ date: tomorrow(), start: '15:00', headcount: 2, venue_type: 'SEMINAR' }));

  const first = await aiService.findSlot(1, { query: '明天下午三点两人研讨室' });
  assert.equal(first.source, 'llm');
  assert.equal(first.needs_followup, true);
  assert.equal(first.question, '用多久？');
  assert.deepEqual(first.options, [60, 120, 180]);

  const second = await aiService.findSlot(1, {
    sessionId: first.session_id,
    durationMinutes: 60,
  });
  assert.equal(second.needs_followup, false);
  assert.equal(second.parsed.end, '16:00');
  assert.ok(second.candidates.length >= 1);
});

test('缺少时间/人数/时长时逐步追问，且每轮回答都写回会话', async (t) => {
  if (!dbUp) return t.skip('数据库不可用');
  await resetTestData();
  useLLM(() => llmReply({ date: tomorrow(), venue_type: 'SEMINAR' }));

  const q1 = await aiService.findSlot(1, { query: '明天找个研讨室' });
  assert.equal(q1.needs_followup, true);
  assert.equal(q1.field, 'start');

  const q2 = await aiService.findSlot(1, { sessionId: q1.session_id, start: '15:00' });
  assert.equal(q2.field, 'headcount', '选完时间后应问人数，而不是重新问时间');
  assert.equal(q2.parsed.start, '15:00', '上一轮回答必须写回会话');

  const q3 = await aiService.findSlot(1, { sessionId: q1.session_id, headcount: 2 });
  assert.equal(q3.field, 'duration');
  assert.equal(q3.parsed.headcount, 2);

  const q4 = await aiService.findSlot(1, { sessionId: q1.session_id, durationMinutes: 60 });
  assert.equal(q4.needs_followup, false);
  assert.equal(q4.parsed.end, '16:00');
  assert.ok(q4.candidates.length >= 1, '补齐信息后应给出候选');
});

test('LLM 超时或返回非法 JSON 时降级为规则解析', async (t) => {
  if (!dbUp) return t.skip('数据库不可用');
  await resetTestData();
  useLLM(() => ({ choices: [{ message: { content: '这不是 JSON' } }] }));
  const res = await aiService.findSlot(1, { query: '明天下午三点两人研讨室' });
  assert.equal(res.source, 'rule');
  assert.equal(res.needs_followup, false);
});

test('LLM 说 15:00 但可用性仍由 SQL 决定：被占时段不出现在候选里', async (t) => {
  if (!dbUp) return t.skip('数据库不可用');
  await resetTestData();
  useLLM(() => llmReply({ date: tomorrow(), start: '15:00', end: '16:00', headcount: 1, venue_type: 'SEMINAR' }));

  // 先占掉研讨室 A 的 15:00—16:00
  const bookingService = require('../src/modules/booking/service');
  const shifted = new Date(Date.now() + 8 * 3600 * 1000);
  const start = new Date(Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth(), shifted.getUTCDate() + 1, 15 - 8, 0));
  const end = new Date(start.getTime() + 3600 * 1000);
  await bookingService.createBooking(2, { resourceId: 1, startAt: start, endAt: end, headcount: 1 });

  const res = await aiService.findSlot(1, { query: '明天下午三点一人研讨室' });
  const seminarA = res.candidates.find((c) => c.venue.id === 1);
  assert.equal(seminarA, undefined, '被占用的研讨室 A 不应出现在候选');
});
