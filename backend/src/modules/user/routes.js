const express = require('express');
const { authRequired } = require('../../middlewares/auth');
const { scope } = require('../../middlewares/scope');

const router = express.Router();

/** 当前登录用户：脚手架阶段只回传 token 中的声明，正式实现补脱敏与信用分 */
router.get('/me', authRequired, scope, (req, res) => {
  res.json({
    data: {
      id: req.user.id,
      role: req.user.role,
      name: req.user.name,
      data_scope: req.dataScope,
    },
  });
});

module.exports = router;
