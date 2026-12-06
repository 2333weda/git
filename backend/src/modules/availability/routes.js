const express = require('express');
const { authRequired } = require('../../middlewares/auth');
const { AppError } = require('../../lib/errors');
const service = require('./service');

const router = express.Router();

router.use(authRequired);

/** S-01 空档查询 */
router.get('/', async (req, res, next) => {
  try {
    const data = await service.getAvailability(req.query);
    res.json({ data, request_id: req.id });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
void AppError;
