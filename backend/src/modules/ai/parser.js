/**
 * AI 找位的自然语言解析：把中文口语解析成结构化槽位（日期 / 时段 / 人数 / 场地类型）。
 * 规则解析是可用的兜底方案；若配置了 AI 服务，可在 service 中替换为模型调用，
 * 接口与返回结构保持不变（见 docs/ai-log.md 的记录）。
 */

const CN_NUM = { 一: 1, 两: 2, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10 };

function parseNumber(text) {
  if (!text) return null;
  if (/^\d+$/.test(text)) return Number(text);
  return CN_NUM[text] || null;
}

function localDateKey(date) {
  const shifted = new Date(date.getTime() + 8 * 3600 * 1000);
  return shifted.toISOString().slice(0, 10);
}

/** 解析「明天下午三点两人安静的地方」这类查询 */
function parseQuery(text, now = new Date()) {
  const q = String(text || '').trim();
  const parsed = {
    date: localDateKey(now),
    start: null,
    end: null,
    headcount: null,
    venue_type: null,
    building: null,
    keywords: [],
  };

  // 日期
  if (/后天/.test(q)) parsed.date = localDateKey(new Date(now.getTime() + 2 * 24 * 3600 * 1000));
  else if (/明天|明日/.test(q)) parsed.date = localDateKey(new Date(now.getTime() + 24 * 3600 * 1000));
  else if (/今天|今日/.test(q)) parsed.date = localDateKey(now);

  // 时段：上午/下午/晚上 + N 点
  const hourMatch = q.match(/(上午|早上|中午|下午|晚上)?\s*([0-9一二两三四五六七八九十]{1,2})\s*(点|时)/);
  if (hourMatch) {
    const period = hourMatch[1];
    let hour = parseNumber(hourMatch[2]);
    if (hour !== null) {
      if ((period === '下午' || period === '晚上') && hour < 12) hour += 12;
      if (period === '中午' && hour < 12) hour += 12;
      if (hour >= 0 && hour < 24) {
        parsed.start = `${String(hour).padStart(2, '0')}:00`;
        parsed.end = `${String(Math.min(23, hour + 2)).padStart(2, '0')}:00`;
      }
    }
  }

  // 时长：两小时
  const durationMatch = q.match(/([0-9一二两三四五六七八九十]{1,2})\s*(小时|钟头)/);
  const duration = durationMatch ? parseNumber(durationMatch[1]) : null;
  if (parsed.start && duration) {
    const startHour = Number(parsed.start.slice(0, 2));
    parsed.end = `${String(Math.min(23, startHour + duration)).padStart(2, '0')}:00`;
  }

  // 人数
  const peopleMatch = q.match(/([0-9一二两三四五六七八九十]{1,2})\s*(人|个人)/);
  if (peopleMatch) parsed.headcount = parseNumber(peopleMatch[1]);

  // 场地类型
  if (/球场|篮球|羽毛球|网球/.test(q)) parsed.venue_type = 'COURT';
  else if (/琴房|钢琴/.test(q)) parsed.venue_type = 'PIANO';
  else if (/自习|安静|考研/.test(q)) parsed.venue_type = 'STUDY';
  else if (/研讨|会议|讨论|小组/.test(q)) parsed.venue_type = 'SEMINAR';

  if (/图书馆/.test(q)) parsed.building = '图书馆';
  else if (/体育馆/.test(q)) parsed.building = '体育馆';
  else if (/教学楼/.test(q)) parsed.building = '教学楼 A';

  parsed.keywords = q.split(/[\s,，。]+/).filter(Boolean).slice(0, 8);
  return parsed;
}

module.exports = { parseQuery, parseNumber };
