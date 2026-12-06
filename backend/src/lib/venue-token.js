const crypto = require('node:crypto');
const { config } = require('../config');

const SECRET = process.env.VENUE_TOKEN_SECRET || config.jwt.secret;
const WINDOW_MS = 60_000;

function tokenFor(resourceId, windowStart) {
  return crypto
    .createHmac('sha256', SECRET)
    .update(`${resourceId}:${windowStart}`)
    .digest('base64url')
    .slice(0, 16);
}

/** 场地签到码：60 秒轮换，一次有效 */
function issueVenueToken(resourceId, now = new Date()) {
  const windowStart = Math.floor(now.getTime() / WINDOW_MS) * WINDOW_MS;
  return {
    venue_token: tokenFor(resourceId, windowStart),
    expires_in: Math.max(1, Math.ceil((windowStart + WINDOW_MS - now.getTime()) / 1000)),
    rotates_at: new Date(windowStart + WINDOW_MS).toISOString(),
  };
}

/** 允许当前窗口与上一窗口，容忍客户端时钟略慢 */
function verifyVenueToken(resourceId, token, now = new Date()) {
  if (!token) return false;
  const windowStart = Math.floor(now.getTime() / WINDOW_MS) * WINDOW_MS;
  return [windowStart, windowStart - WINDOW_MS].some(
    (w) => tokenFor(resourceId, w) === String(token),
  );
}

module.exports = { issueVenueToken, verifyVenueToken };
