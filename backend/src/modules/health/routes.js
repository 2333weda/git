const express = require('express');
const { ping } = require('../../db/pool');

const router = express.Router();

/** 存活探针：进程在跑就返回 200，不依赖数据库 */
router.get('/healthz', (_req, res) => {
  res.json({
    data: { status: 'ok', uptime: Math.round(process.uptime()) },
  });
});

/** 就绪探针：数据库可用才返回 200 */
router.get('/readyz', async (_req, res) => {
  try {
    await ping();
    res.json({ data: { status: 'ready', db: 'ok' } });
  } catch (err) {
    res.status(503).json({
      error: { code: 'DB_UNAVAILABLE', message: '数据库不可用' },
      request_id: res.getHeader('X-Request-Id'),
    });
    void err;
  }
});

module.exports = router;
