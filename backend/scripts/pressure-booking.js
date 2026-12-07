/**
 * 并发压测：10 个请求同时抢同一场地同一时段，只允许 1 个成功。
 * 用法：node scripts/pressure-booking.js
 * 依赖：后端已启动（默认 http://127.0.0.1:3000），数据库可用。
 */
const BASE = process.env.API_BASE || 'http://127.0.0.1:3000/api/v1';

function tomorrowAt(hour) {
  const d = new Date(Date.now() + 8 * 3600 * 1000 + 86400000);
  const date = d.toISOString().slice(0, 10);
  return `${date}T${String(hour).padStart(2, '0')}:00:00+08:00`;
}

async function login() {
  const res = await fetch(`${BASE}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code: 'dev:1' }),
  });
  if (!res.ok) throw new Error(`登录失败: ${res.status}`);
  const body = await res.json();
  return body.data.access_token;
}

async function book(token, startAt, endAt) {
  const res = await fetch(`${BASE}/bookings`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ resource_id: 1, start_at: startAt, end_at: endAt, headcount: 2 }),
  });
  const body = await res.json().catch(() => ({}));
  return { status: res.status, code: body.error && body.error.code, id: body.data && body.data.id };
}

(async () => {
  const token = await login();
  const start = tomorrowAt(10);
  const end = tomorrowAt(11);

  console.log(`并发目标：${start} ~ ${end}（10 个请求同时到达）`);
  const results = await Promise.all(Array.from({ length: 10 }, () => book(token, start, end)));

  const ok = results.filter((r) => r.status === 201);
  const conflict = results.filter((r) => r.status === 409);
  const other = results.filter((r) => r.status !== 201 && r.status !== 409);

  console.log(`成功 ${ok.length} 个，冲突 ${conflict.length} 个，其他 ${other.length} 个`);
  if (other.length) console.log('其他响应：', other);

  console.log(ok.length === 1 && conflict.length === 9 ? '✅ 通过：10 并发只成功 1 个' : '❌ 未通过');

  // 清理：取消成功的那条，避免污染演示数据
  if (ok.length && ok[0].id) {
    const res = await fetch(`${BASE}/bookings/${ok[0].id}/cancel`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ reason: 'OTHER' }),
    });
    console.log(`清理成功预约：HTTP ${res.status}`);
  }
  process.exit(ok.length === 1 && conflict.length === 9 ? 0 : 1);
})();
