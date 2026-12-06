const express = require('express');
const { z } = require('zod');
const { authRequired } = require('../../middlewares/auth');
const { validate } = require('../../middlewares/validate');
const { AppError } = require('../../lib/errors');
const service = require('./service');
const checkinService = require('../checkin/service');

const router = express.Router();

const isoTime = z.string().datetime({ offset: true, message: '时间须为带时区的 ISO 8601 字符串' });

const createSchema = z.object({
  resource_id: z.number().int().positive(),
  start_at: isoTime,
  end_at: isoTime,
  headcount: z.number().int().min(1).max(100).default(1),
  remark: z.string().max(100).optional(),
});

const cancelSchema = z.object({
  reason: z.enum(['TEMPORARY', 'LOCATION_CHANGED', 'OTHER']).default('OTHER'),
});

router.use(authRequired);

/** 提交预约（S-02） */
router.post('/', validate(createSchema), async (req, res, next) => {
  try {
    const body = req.validated;
    const booking = await service.createBooking(
      req.user.id,
      {
        resourceId: body.resource_id,
        startAt: body.start_at,
        endAt: body.end_at,
        headcount: body.headcount,
        remark: body.remark,
      },
      { ip: req.ip },
    );
    res.status(201).json({ data: booking, request_id: req.id });
  } catch (err) {
    next(err);
  }
});

/** 我的预约（S-04） */
router.get('/', async (req, res, next) => {
  try {
    const data = await service.listMyBookings(req.user.id, {
      status: req.query.status,
      from: req.query.from,
      to: req.query.to,
      page: req.query.page,
      pageSize: req.query.page_size,
    });
    res.json({ data, request_id: req.id });
  } catch (err) {
    next(err);
  }
});

router.get('/:id', async (req, res, next) => {
  try {
    const data = await service.getBooking(req.user.id, Number(req.params.id), req.user.role);
    res.json({ data, request_id: req.id });
  } catch (err) {
    next(err);
  }
});

/** 取消预约 */
router.post('/:id/cancel', validate(cancelSchema), async (req, res, next) => {
  try {
    const data = await service.cancelBooking(req.user.id, Number(req.params.id), req.validated.reason, {
      ip: req.ip,
    });
    res.json({ data, request_id: req.id });
  } catch (err) {
    next(err);
  }
});

/** 提前结束 */
router.post('/:id/finish', async (req, res, next) => {
  try {
    const data = await service.finishBooking(req.user.id, Number(req.params.id), { ip: req.ip });
    res.json({ data, request_id: req.id });
  } catch (err) {
    next(err);
  }
});

/** 扫码签到（S-03） */
router.post(
  '/:id/checkin',
  validate(z.object({ venue_token: z.string().min(4).max(64) })),
  async (req, res, next) => {
    try {
      const data = await checkinService.checkin(
        req.user.id,
        Number(req.params.id),
        req.validated.venue_token,
        { ip: req.ip },
      );
      res.json({ data, request_id: req.id });
    } catch (err) {
      next(err);
    }
  },
);

module.exports = router;
void AppError;
