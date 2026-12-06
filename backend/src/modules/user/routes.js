const express = require('express');
const { authRequired } = require('../../middlewares/auth');
const { scope } = require('../../middlewares/scope');
const authService = require('../auth/service');

const router = express.Router();

/** 当前登录用户：从数据库读取，含信用分与停权截止时间 */
router.get('/me', authRequired, scope, async (req, res, next) => {
  try {
    const data = await authService.me(req.user.id);
    res.json({ data: { ...data, data_scope: req.dataScope }, request_id: req.id });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
