const express = require('express');
const { z } = require('zod');
const { authRequired } = require('../../middlewares/auth');
const { validate } = require('../../middlewares/validate');
const service = require('./service');

const router = express.Router();

/** AI 找位：自然语言 → 场地与可用时段 */
router.post('/ai/find-slot', authRequired, validate(z.object({ query: z.string().min(1).max(200) })), async (req, res, next) => {
  try {
    const data = await service.findSlot(req.user.id, req.validated.query);
    res.json({ data, request_id: req.id });
  } catch (err) {
    next(err);
  }
});

router.get('/me/ai-sessions', authRequired, async (req, res, next) => {
  try {
    res.json({ data: await service.listSessions(req.user.id, req.query), request_id: req.id });
  } catch (err) {
    next(err);
  }
});

router.delete('/me/ai-sessions/:id', authRequired, async (req, res, next) => {
  try {
    res.json({ data: await service.deleteSession(req.user.id, Number(req.params.id)), request_id: req.id });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
