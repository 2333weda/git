/**
 * 时间工具：所有业务判定以 Asia/Shanghai 为准。
 * 数据库存本地时间（+08:00），接口输出带 +08:00 偏移。
 */
const TZ = 'Asia/Shanghai';
const MINUTE = 60 * 1000;

const dayFmt = new Intl.DateTimeFormat('en-CA', {
  timeZone: TZ,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** 返回 'YYYY-MM-DD'（Asia/Shanghai 自然日） */
function localDateKey(date) {
  return dayFmt.format(date instanceof Date ? date : new Date(date));
}

function isSameLocalDay(a, b) {
  return localDateKey(a) === localDateKey(b);
}

/** 分钟差：to - from */
function minutesBetween(from, to) {
  return (new Date(to).getTime() - new Date(from).getTime()) / MINUTE;
}

/** 判断时间是否对齐到 granularity 分钟（基于 UTC 毫秒，30 分钟网格与时区无关） */
function isAligned(date, granularityMinutes) {
  return new Date(date).getTime() % (granularityMinutes * MINUTE) === 0;
}

/** 按 Asia/Shanghai 自然日加减天数 */
function addDays(date, days) {
  const d = new Date(date);
  d.setUTCDate(d.getUTCDate() + days);
  return d;
}

function addMinutes(date, minutes) {
  return new Date(new Date(date).getTime() + minutes * MINUTE);
}

/** 输出 ISO 字符串（+08:00） */
function toApiTime(date) {
  const d = new Date(date);
  const pad = (n) => String(n).padStart(2, '0');
  // 以 UTC 表示 +08:00 本地时间
  const shifted = new Date(d.getTime() + 8 * 60 * MINUTE);
  return (
    `${shifted.getUTCFullYear()}-${pad(shifted.getUTCMonth() + 1)}-${pad(shifted.getUTCDate())}` +
    `T${pad(shifted.getUTCHours())}:${pad(shifted.getUTCMinutes())}:${pad(shifted.getUTCSeconds())}+08:00`
  );
}

/** 返回 'YYYY-MM-DD'（Asia/Shanghai 自然日），作为 localDateKey 的别名供统计使用 */
const toDateKey = localDateKey;

module.exports = {
  TZ,
  MINUTE,
  localDateKey,
  toDateKey,
  isSameLocalDay,
  minutesBetween,
  isAligned,
  addDays,
  addMinutes,
  toApiTime,
};
