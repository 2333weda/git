const express = require('express');
const { z } = require('zod');
const { validate } = require('../../middlewares/validate');
const { authRequired } = require('../../middlewares/auth');
const { AppError } = require('../../lib/errors');
const { isProd } = require('../../config');
const service = require('./service');

const router = express.Router();

/** 小程序登录（S 端）：code → openid（未配置 AppID 时支持 dev:<userId> 兜底） */
router.post(
  '/login',
  validate(z.object({ code: z.string().min(1).max(128) })),
  async (req, res, next) => {
    try {
      const data = await service.wxLogin(req.validated.code);
      res.json({ data, request_id: req.id });
    } catch (err) {
      next(err);
    }
  },
);

/** 管理端登录：账号（学号/工号）+ 密码 */
router.post(
  '/admin/login',
  validate(z.object({ account: z.string().min(1).max(32), password: z.string().min(1).max(64) })),
  async (req, res, next) => {
    try {
      const data = await service.adminLogin(req.validated.account, req.validated.password);
      res.json({ data, request_id: req.id });
    } catch (err) {
      next(err);
    }
  },
);

/** 刷新 token */
router.post('/refresh', authRequired, async (req, res, next) => {
  try {
    const data = await service.refresh(req.user.id);
    res.json({ data, request_id: req.id });
  } catch (err) {
    next(err);
  }
});

/** 开发用签发 token：仅非生产环境开放 */
router.post('/dev/token', (req, res, next) => {
  if (isProd) return next(AppError.notFound('接口'));
  const schema = z.object({
    id: z.number().int().positive().default(1),
    role: z.enum(['STUDENT', 'MANAGER', 'COLLEGE_ADMIN']).default('STUDENT'),
    name: z.string().default('测试用户'),
  });
  const parsed = schema.safeParse(req.body ?? {});
  if (!parsed.success) return next(AppError.validation({ fields: parsed.error.issues }));
  const { signToken } = require('../../lib/jwt');
  const { id, role, name } = parsed.data;
  return res.json({ data: { access_token: signToken({ id, role, name }), expires_in: 7200 } });
});

module.exports = router;
