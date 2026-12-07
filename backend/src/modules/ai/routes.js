const express = require('express');
const { z } = require('zod');
const { authRequired } = require('../../middlewares/auth');
const { validate } = require('../../middlewares/validate');
const service = require('./service');

const router = express.Router();

const findSchema = z
  .object({
    query: z.string().min(1).max(200).optional(),
    sessionId: z.number().int().positive().optional(),
    start: z.string().regex(/^\d{2}:\d{2}$/).optional(),
    headcount: z.number().int().min(1).max(100).optional(),
    durationMinutes: z.number().int().min(30).max(480).optional(),
  })
  .refine((d) => d.query || d.sessionId, { message: 'query 或 sessionId 至少提供一个' });

/** AI 找位：LLM 抽槽位 → 缺信息追问 → SQL 查可用 → 3 个候选带理由 */
router.post('/ai/find-slot', authRequired, validate(findSchema), async (req, res, next) => {
  try {
    const data = await service.findSlot(req.user.id, req.validated);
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
