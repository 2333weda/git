const { randomUUID } = require('node:crypto');

/** 为每个请求生成 request_id，写入响应头并与日志关联 */
function requestId(req, res, next) {
  req.id = req.get('X-Request-Id') || randomUUID().replace(/-/g, '').slice(0, 12);
  res.setHeader('X-Request-Id', req.id);
  next();
}

module.exports = { requestId };
