const express = require('express');
const { z } = require('zod');
const { authRequired } = require('../../middlewares/auth');
const { validate } = require('../../middlewares/validate');
const service = require('./service');

const router = express.Router();

const requestSchema = z.object({
  resource_id: z.number().int().positive().nullable().optional(),
  start_at: z.string().datetime({ offset: true }),
  end_at: z.string().datetime({ offset: true }),
  request_type: z.enum(['OVER_LONG', 'CROSS_VENUE', 'COMPENSATION']),
  reason: z.string().min(1).max(200),
});

/** 学生提交特殊预约申请（M-02） */
router.post('/approval-requests', authRequired, validate(requestSchema), async (req, res, next) => {
  try {
    const body = req.validated;
    const data = await service.createRequest(req.user.id, {
      resourceId: body.resource_id || null,
      startAt: body.start_at,
      endAt: body.end_at,
      requestType: body.request_type,
      reason: body.reason,
    });
    res.status(201).json({ data, request_id: req.id });
  } catch (err) {
    next(err);
  }
});

router.get('/me/approval-requests', authRequired, async (req, res, next) => {
  try {
    res.json({ data: { items: await service.listMine(req.user.id) }, request_id: req.id });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
