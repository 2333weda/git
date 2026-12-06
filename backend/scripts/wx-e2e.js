/**
 * 微信小程序端到端验证：通过 miniprogram-automator 驱动真实开发者工具，
 * 打开 6 个页面、执行关键交互并截图。
 *
 * 前置：
 *   1. 后端在 127.0.0.1:3000 运行
 *   2. 开发者工具已打开本项目，且已执行 cli auto --auto-port 9420
 * 运行：node scripts/wx-e2e.js
 */
const fs = require('node:fs');
const path = require('node:path');
const automator = require('miniprogram-automator');

const WS_ENDPOINT = process.env.WX_AUTO_WS || 'ws://127.0.0.1:9420';
const OUT_DIR = path.join(__dirname, '..', 'var', 'screenshots');
const API = 'http://127.0.0.1:3000/api/v1';

function localDate(offsetDays = 0) {
  const d = new Date(Date.now() + 8 * 3600 * 1000 + offsetDays * 86400000);
  return d.toISOString().slice(0, 10);
}

async function api(pathname, { method = 'GET', body, token } = {}) {
  const res = await fetch(API + pathname, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  return res.json();
}

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const shot = async (mp, name) => {
    const file = path.join(OUT_DIR, `${name}.png`);
    await mp.screenshot({ path: file });
    console.log('[shot]', file);
    return file;
  };

  const mp = await automator.connect({ wsEndpoint: WS_ENDPOINT });
  console.log('[connect] ok');

  // 1. 找场地首页
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  let page = await mp.reLaunch('/pages/availability/index');
  await sleep(3500);
  let data = await page.data();
  console.log('[S-01] venues =', data.venues.length, '| slots before select =', data.slots.length, '| loading =', data.loading);
  await shot(mp, '01-availability');

  // 2. AI 找位
  const input = await page.$('.ai-input');
  if (input) await input.input('明天下午三点两人研讨室');
  const aiBtn = await page.$('.ai-actions .btn');
  if (aiBtn) await aiBtn.tap();
  await sleep(3500);
  data = await page.data();
  console.log('[S-01 AI] parsed =', JSON.stringify(data.aiResult && data.aiResult.parsed));
  console.log('[S-01 AI] candidates =', (data.candidates || []).length, '| followup =', !!(data.followup));
  await shot(mp, '02-ai-result');

  // 3. 下单页
  page = await mp.navigateTo(
    `/pages/booking/index?resourceId=1&name=${encodeURIComponent('研讨室 A')}` +
      `&start=${encodeURIComponent(`${localDate(1)}T15:00:00+08:00`)}` +
      `&end=${encodeURIComponent(`${localDate(1)}T16:00:00+08:00`)}`,
  );
  await sleep(1500);
  data = await page.data();
  console.log('[S-02] booking page =', data.name, data.start);
  await shot(mp, '03-booking');

  // 4. 通过接口创建一条预约，让列表有数据（避开原生弹窗阻塞自动化）
  const login = await api('/auth/login', { method: 'POST', body: { code: 'dev:1' } });
  const token = login.data.access_token;
  const created = await api('/bookings', {
    method: 'POST',
    token,
    body: {
      resource_id: 1,
      start_at: `${localDate(1)}T15:00:00+08:00`,
      end_at: `${localDate(1)}T16:00:00+08:00`,
      headcount: 2,
      remark: '自动化联调',
    },
  });
  console.log('[booking created]', created.data && created.data.booking_no, created.error && created.error.code);

  // 5. 我的预约
  page = await mp.switchTab('/pages/bookings/index');
  await sleep(2000);
  data = await page.data();
  console.log('[S-04] items =', data.items.length, data.items[0] && data.items[0].status_text);
  await shot(mp, '04-bookings');

  // 6. 信用分
  page = await mp.switchTab('/pages/credit/index');
  await sleep(2000);
  data = await page.data();
  console.log('[S-06] credit =', data.credit && data.credit.credit_score, 'records =', data.records.length);
  await shot(mp, '05-credit');

  // 7. 签到页
  const bookingId = created.data && created.data.id;
  if (bookingId) {
    page = await mp.navigateTo(`/pages/checkin/index?id=${bookingId}`);
    await sleep(1500);
    await shot(mp, '06-checkin');
  }

  // 8. 申诉页
  page = await mp.navigateTo('/pages/appeal/index?id=999');
  await sleep(1200);
  await shot(mp, '07-appeal');

  await mp.disconnect();
  console.log('[done] screenshots in', OUT_DIR);
}

main().catch((err) => {
  console.error('[fail]', err && err.message ? err.message : err);
  process.exit(1);
});
