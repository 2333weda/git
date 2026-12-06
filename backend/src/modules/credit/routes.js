const express = require('express');
const { authRequired } = require('../../middlewares/auth');
const service = require('./service');

const router = express.Router();

router.get('/me/credit', authRequired, async (req, res, next) => {
  try {
    res.json({ data: await service.getCredit(req.user.id), request_id: req.id });
  } catch (err) {
    next(err);
  }
});

router.get('/me/credit/records', authRequired, async (req, res, next) => {
  try {
    const data = await service.listRecords(req.user.id, req.query);
    res.json({ data, request_id: req.id });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
