const express = require('express');
const { z } = require('zod');
const { authRequired } = require('../../middlewares/auth');
const { validate } = require('../../middlewares/validate');
const service = require('./service');

const router = express.Router();

const appealSchema = z.object({
  content: z.string().min(1).max(200),
  images: z.array(z.string().max(255)).max(3).optional(),
});

/** 提交申诉（S-05） */
router.post('/bookings/:id/appeals', authRequired, validate(appealSchema), async (req, res, next) => {
  try {
    const data = await service.createAppeal(req.user.id, Number(req.params.id), req.validated);
    res.status(201).json({ data, request_id: req.id });
  } catch (err) {
    next(err);
  }
});

router.get('/me/appeals', authRequired, async (req, res, next) => {
  try {
    const data = await service.listMine(req.user.id, req.query);
    res.json({ data, request_id: req.id });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
