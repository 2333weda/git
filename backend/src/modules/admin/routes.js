const express = require('express');
const { z } = require('zod');
const { authRequired, requireRole } = require('../../middlewares/auth');
const { validate } = require('../../middlewares/validate');
const { issueVenueToken } = require('../../lib/venue-token');
const checkinService = require('../checkin/service');
const appealService = require('../appeal/service');
const approvalService = require('../approval/service');
const statsService = require('../stats/service');
const logService = require('../log/service');
const { isManagerOf } = require('../checkin/repository');
const { AppError } = require('../../lib/errors');

const router = express.Router();

router.use(authRequired, requireRole('MANAGER', 'COLLEGE_ADMIN'));

/** 管理端补录签到（必须填写原因） */
router.post('/bookings/:id/checkin', validate(z.object({ remark: z.string().min(1).max(100) })), async (req, res, next) => {
  try {
    const data = await checkinService.adminCheckin(
      req.user,
      Number(req.params.id),
      req.validated.remark,
      { ip: req.ip },
    );
    res.json({ data, request_id: req.id });
  } catch (err) {
    next(err);
  }
});

/** 轮换场地签到二维码 token（MANAGER 仅限绑定场地） */
router.post('/venues/:id/qr-token', async (req, res, next) => {
  try {
    const resourceId = Number(req.params.id);
    if (req.user.role === 'MANAGER' && !(await isManagerOf(req.user.id, resourceId))) {
      throw new AppError('SCOPE_DENIED');
    }
    const token = issueVenueToken(resourceId);
    res.json({ data: token, request_id: req.id });
  } catch (err) {
    next(err);
  }
});

/** 申诉列表（MANAGER 只看绑定场地） */
router.get('/appeals', async (req, res, next) => {
  try {
    const data = await appealService.listForAdmin(req.user, req.query);
    res.json({ data: { items: data, total: data.length }, request_id: req.id });
  } catch (err) {
    next(err);
  }
});

/** 审核申诉：approve 通过 / reject 驳回 */
for (const action of ['approve', 'reject']) {
  router.post(`/appeals/:id/${action}`, validate(z.object({ note: z.string().max(200).optional() })), async (req, res, next) => {
    try {
      const data = await appealService.decide(req.user, Number(req.params.id), action, req.validated.note);
      res.json({ data, request_id: req.id });
    } catch (err) {
      next(err);
    }
  });
}

/** 审批列表（MANAGER 只看绑定场地，且看不到跨场地申请） */
router.get('/approvals', async (req, res, next) => {
  try {
    const items = await approvalService.listForAdmin(req.user, req.query);
    res.json({ data: { items, total: items.length }, request_id: req.id });
  } catch (err) {
    next(err);
  }
});

for (const action of ['approve', 'reject']) {
  router.post(`/approvals/:id/${action}`, validate(z.object({ note: z.string().max(200).optional() })), async (req, res, next) => {
    try {
      const data = await approvalService.decide(req.user, Number(req.params.id), action, req.validated.note);
      res.json({ data, request_id: req.id });
    } catch (err) {
      next(err);
    }
  });
}

/** 爽约名单（M-04） */
router.get('/no-shows', async (req, res, next) => {
  try {
    const data = await statsService.listNoShows(req.user, req.query);
    res.json({ data, request_id: req.id });
  } catch (err) {
    next(err);
  }
});

/** 利用率统计（M-05） */
router.get('/utilization', async (req, res, next) => {
  try {
    const data = await statsService.utilization(req.user, req.query);
    res.json({ data, request_id: req.id });
  } catch (err) {
    next(err);
  }
});

/** 导出任务：生成 CSV 并返回下载地址（24 小时失效） */
router.post('/exports', validate(z.object({ type: z.enum(['NO_SHOW', 'UTILIZATION']), params: z.record(z.any()).optional() })), async (req, res, next) => {
  try {
    const data = await statsService.createExport(req.user, req.validated.type, req.validated.params || {});
    res.status(202).json({ data, request_id: req.id });
  } catch (err) {
    next(err);
  }
});

router.get('/exports/:id/download', async (req, res, next) => {
  try {
    const { filename, csv } = await statsService.downloadExport(req.user, Number(req.params.id));
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send('\uFEFF' + csv);
  } catch (err) {
    next(err);
  }
});

/** 操作日志（M-06，只读） */
router.get('/operation-logs', async (req, res, next) => {
  try {
    const data = await logService.list(req.user, req.query);
    res.json({ data, request_id: req.id });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
