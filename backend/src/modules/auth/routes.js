const express = require('express');
const { z } = require('zod');
const { validate } = require('../../middlewares/validate');
const { AppError } = require('../../lib/errors');
const { signToken } = require('../../lib/jwt');
const { config, isProd } = require('../../config');
const { logger } = require('../../lib/logger');

const router = express.Router();

const loginSchema = z.object({ code: z.string().min(1) });

/**
 * 小程序登录：code → openid → 学号绑定 → JWT。
 * 依赖数据库与微信接口，脚手架阶段返回 501，接口契约见 docs/api/接口契约.md 2.1。
 */
router.post('/login', validate(loginSchema), (req, res, next) => {
  if (!config.wx.appid || !config.wx.secret) {
    return next(AppError.notImplemented('微信登录'));
  }
  logger.info({ request_id: req.id }, 'wx login requested');
  return next(AppError.notImplemented('微信登录'));
});

/**
 * 管理端登录：账号 + 密码。
 * 待 user 模块落地后接入 bcrypt 校验与停用检查。
 */
router.post('/admin/login', (req, res, next) => {
  logger.info({ request_id: req.id }, 'admin login requested');
  return next(AppError.notImplemented('管理端登录'));
});

/** 刷新 token */
router.post('/refresh', (req, res, next) => {
  return next(AppError.notImplemented('token 刷新'));
});

/**
 * 开发用签发 token：仅非生产环境开放，用于前端联调与接口测试。
 * 正式实现后删除。
 */
router.post('/dev/token', (req, res, next) => {
  if (isProd) return next(AppError.notFound('接口'));
  const schema = z.object({
    id: z.number().int().positive().default(1),
    role: z.enum(['STUDENT', 'MANAGER', 'COLLEGE_ADMIN']).default('STUDENT'),
    name: z.string().default('测试用户'),
  });
  const parsed = schema.safeParse(req.body ?? {});
  if (!parsed.success) return next(AppError.validation({ fields: parsed.error.issues }));
  const { id, role, name } = parsed.data;
  return res.json({ data: { access_token: signToken({ id, role, name }), expires_in: 7200 } });
});

module.exports = router;
