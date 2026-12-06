/** 时间展示：把 ISO 字符串转成「MM-DD HH:mm」 */
function fmtTime(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  const s = new Date(d.getTime() + 8 * 3600 * 1000);
  const p = (n) => String(n).padStart(2, '0');
  return `${p(s.getUTCMonth() + 1)}-${p(s.getUTCDate())} ${p(s.getUTCHours())}:${p(s.getUTCMinutes())}`;
}

/** 「12-07 15:00 ~ 16:00」；同一天时结束只显示时间 */
function fmtRange(startIso, endIso) {
  const s = fmtTime(startIso);
  const e = fmtTime(endIso);
  if (!s || !e) return `${s} ~ ${e}`;
  const sameDay = s.slice(0, 5) === e.slice(0, 5);
  return `${s} ~ ${sameDay ? e.slice(6) : e}`;
}

module.exports = { fmtTime, fmtRange };
