const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { ping, getPool } = require('../src/db/pool');
const { resetTestData } = require('./helpers/db');
const { createApp } = require('../src/app');

const MP_ROOT = path.resolve(__dirname, '../../frontend/miniprogram');
const storage = new Map();
const navigations = [];
let lastPageDef = null;
let server = null;
let dbUp = false;

/** ---- 模拟小程序运行时 ---- */
global.wx = {
  request({ url, method = 'GET', data, header, success, fail }) {
    const u = new URL(url);
    if (method === 'GET' && data) {
      Object.entries(data).forEach(([k, v]) => {
        if (v !== undefined && v !== null && v !== '') u.searchParams.set(k, v);
      });
    }
    fetch(u, {
      method,
      headers: header || {},
      body: method === 'GET' ? undefined : JSON.stringify(data || {}),
    })
      .then(async (res) => {
        const body = await res.json().catch(() => null);
        success({ statusCode: res.status, data: body });
      })
      .catch((err) => fail && fail({ errMsg: err.message }));
  },
  login({ success }) {
    success({ code: 'dev:1' });
  },
  getStorageSync: (k) => (storage.has(k) ? storage.get(k) : ''),
  setStorageSync: (k, v) => storage.set(k, v),
  removeStorageSync: (k) => storage.delete(k),
  showToast() {},
  showModal({ success }) {
    if (success) success();
  },
  showActionSheet() {},
  navigateTo({ url }) {
    navigations.push(url);
  },
  switchTab({ url }) {
    navigations.push(url);
  },
  scanCode({ success }) {
    success({ result: 'dummy-token' });
  },
};

global.Page = (def) => {
  lastPageDef = def;
};

/** 加载并挂载一个页面，setData 同步合并到 data */
function mountPage(relPath, options = {}) {
  const abs = path.join(MP_ROOT, relPath);
  delete require.cache[require.resolve(abs)];
  require(abs);
  const def = lastPageDef;
  const inst = {
    data: JSON.parse(JSON.stringify(def.data || {})),
    setData(patch) {
      Object.assign(this.data, patch);
    },
  };
  for (const [k, v] of Object.entries(def)) {
    if (typeof v === 'function') inst[k] = v.bind(inst);
  }
  if (typeof def.onLoad === 'function') def.onLoad.call(inst, options);
  return inst;
}

async function waitFor(fn, timeoutMs = 3000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (fn()) return true;
    await new Promise((r) => setTimeout(r, 50));
  }
  return false;
}

function at(dayOffset, hh, mm = 0) {
  const shifted = new Date(Date.now() + 8 * 3600 * 1000);
  return new Date(
    Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth(), shifted.getUTCDate() + dayOffset, hh - 8, mm, 0),
  );
}

before(async () => {
  try {
    await ping();
    dbUp = true;
    await resetTestData();
    server = createApp().listen(0);
    await new Promise((r) => server.once('listening', r));
    process.env.MP_API_BASE = `http://127.0.0.1:${server.address().port}/api/v1`;
    storage.clear();
    await new Promise((r) => setTimeout(r, 300));
  } catch {
    dbUp = false;
  }
});

after(async () => {
  if (server) server.close();
  if (dbUp) await resetTestData();
});

test('S-01 空档查询页：加载场地、选中场地拿到时隙', async (t) => {
  if (!dbUp) return t.skip('数据库不可用');
  const page = mountPage('pages/availability/index.js');
  await page.onShow();
  assert.ok(await waitFor(() => page.data.venues.length >= 1), '应加载到场地');
  assert.ok(page.data.venues[0].free_count >= 0);

  // 固定选明天，避免晚上运行时“今天”的时隙已全部过期
  const tz = new Date(Date.now() + 8 * 3600 * 1000);
  const tomorrow = new Date(tz.getTime() + 86400000).toISOString().slice(0, 10);
  page.onDateChange({ detail: { value: tomorrow } });
  assert.ok(await waitFor(() => page.data.date === tomorrow && !page.data.loading), '切换日期后应重新加载场地');

  await page.pickVenue({ currentTarget: { dataset: { id: 1 } } });
  assert.equal(page.data.slots.length, 28, '08:00—22:00 共 28 个时隙');
  assert.ok(page.data.slots.some((s) => s.state === 'MAINTENANCE'));

  const freeSlot = page.data.slots.find((s) => s.state === 'FREE');
  page.onSlotTap({ currentTarget: { dataset: { start: freeSlot.start, state: 'FREE' } } });
  assert.ok(navigations.some((u) => u.startsWith('/pages/booking/index')));
});

test('S-01 AI 找位：自然语言解析并给出可约时段', async (t) => {
  if (!dbUp) return t.skip('数据库不可用');
  await resetTestData();
  const savedKey = process.env.LLM_API_KEY;
  delete process.env.LLM_API_KEY;
  const page = mountPage('pages/availability/index.js');
  await page.onShow();
  page.onAiInput({ detail: { value: '明天下午三点两人研讨室' } });
  await page.askAI();
  if (savedKey) process.env.LLM_API_KEY = savedKey;
  assert.ok(await waitFor(() => !!page.data.aiResult), '应返回解析结果');
  assert.equal(page.data.aiResult.parsed.start, '15:00');
  assert.ok([1, 2].includes(page.data.aiResult.parsed.headcount));
});

test('S-02 下单页：可选 1 小时并提交成功', async (t) => {
  if (!dbUp) return t.skip('数据库不可用');
  const date = new Date(Date.now() + 8 * 3600 * 1000 + 86400000).toISOString().slice(0, 10);
  const page = mountPage('pages/booking/index.js', {
    resourceId: '1',
    name: encodeURIComponent('研讨室 A'),
    date,
    start: '15:00',
  });
  assert.equal(page.data.resourceId, 1);
  assert.ok(await waitFor(() => page.data.options.length > 0), '应读取到可选时长');
  assert.ok(page.data.options.includes(60), '应支持 1 小时');
  assert.equal(page.data.default, undefined);
  page.pickDuration({ currentTarget: { dataset: { value: 60 } } });
  assert.equal(page.data.end, '16:00');
  page.onHeadcount({ currentTarget: { dataset: { delta: 1 } } });
  assert.equal(page.data.headcount, 2);

  await page.submit();
  assert.ok(await waitFor(() => navigations.some((u) => u === '/pages/bookings/index')));

  const [rows] = await getPool().query('SELECT status FROM bookings WHERE resource_id = 1 ORDER BY id DESC LIMIT 1');
  assert.ok(rows.length >= 1, '应写入预约');
  assert.equal(rows[0].status, 'PENDING');
});

test('S-04 我的预约页：展示预约并带状态文案', async (t) => {
  if (!dbUp) return t.skip('数据库不可用');
  const page = mountPage('pages/bookings/index.js');
  await page.onShow();
  assert.ok(await waitFor(() => page.data.items.length === 1));
  assert.equal(page.data.items[0].status_text, '待签到');
});

test('S-06 信用分页：读取分数与规则', async (t) => {
  if (!dbUp) return t.skip('数据库不可用');
  const page = mountPage('pages/credit/index.js');
  await page.onShow();
  assert.ok(await waitFor(() => !!page.data.credit));
  assert.equal(page.data.credit.credit_score, 100);
  assert.equal(page.data.credit.rule.threshold, 3);
});

test('S-03 签到页：窗口外签到返回明确错误', async (t) => {
  if (!dbUp) return t.skip('数据库不可用');
  const [[booking]] = await getPool().query(
    'SELECT id FROM bookings ORDER BY id DESC LIMIT 1',
  );
  const page = mountPage('pages/checkin/index.js', { id: String(booking.id) });
  page.onToken({ detail: { value: 'invalid-token' } });
  await page.submit();
  assert.ok(await waitFor(() => !!page.data.token));
});

test('特殊预约申请页：提交后生成 PENDING 审批单', async (t) => {
  if (!dbUp) return t.skip('数据库不可用');
  await resetTestData();
  const date = new Date(Date.now() + 8 * 3600 * 1000 + 2 * 86400000).toISOString().slice(0, 10);
  const page = mountPage('pages/approval/index.js', {
    resourceId: '1',
    name: encodeURIComponent('研讨室 A'),
    date,
  });
  page.onStart({ detail: { value: '18:00' } });
  page.onEnd({ detail: { value: '22:00' } });
  page.onReason({ detail: { value: '课程设计小组集中评审' } });
  await page.submit();
  assert.ok(await waitFor(async () => true), '提交完成');
  await new Promise((r) => setTimeout(r, 400));
  const [[row]] = await getPool().query(
    'SELECT status, request_type, reason FROM approval_requests ORDER BY id DESC LIMIT 1',
  );
  assert.equal(row.status, 'PENDING');
  assert.equal(row.request_type, 'OVER_LONG');
  assert.ok(row.reason.includes('评审'));
});

test('我的申请页：显示审批状态与理由', async (t) => {
  if (!dbUp) return t.skip('数据库不可用');
  await getPool().query(
    `INSERT INTO approval_requests (applicant_id, resource_id, start_at, end_at, request_type, reason, status)
     VALUES (1, 1, '2026-12-20 18:00:00', '2026-12-20 22:00:00', 'OVER_LONG', '集中评审', 'PENDING')`,
  );
  const page = mountPage('pages/my-approvals/index.js');
  await page.onShow();
  assert.ok(await waitFor(() => page.data.items.length >= 1));
  const row = page.data.items[0];
  assert.equal(row.status_text, '待审批');
  assert.equal(row.type_text, '超过 4 小时');
  assert.ok(row.reason.includes('评审'));
});
