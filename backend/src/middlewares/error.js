const { AppError } = require('../lib/errors');
const { ERROR_CODES } = require('../config/errors');
const { logger } = require('../lib/logger');

/** 统一错误输出：{ error: { code, message, details }, request_id } */
function errorHandler(err, req, res, _next) {
  const isApp = err instanceof AppError;
  const code = isApp ? err.code : 'INTERNAL_ERROR';
  const meta = ERROR_CODES[code] || ERROR_CODES.INTERNAL_ERROR;

  if (!isApp) {
    logger.error({ err, request_id: req.id, path: req.originalUrl }, 'unhandled error');
  } else if (err.httpStatus >= 500) {
    logger.error({ err, request_id: req.id, path: req.originalUrl }, 'server error');
  } else {
    logger.warn({ code, request_id: req.id, path: req.originalUrl }, err.message);
  }

  res.status(isApp ? err.httpStatus : 500).json({
    error: {
      code,
      message: isApp ? err.message : meta.message,
      ...(isApp && err.details ? { details: err.details } : {}),
    },
    request_id: req.id,
  });
}

/** 未匹配路由 */
function notFoundHandler(req, _res, next) {
  next(AppError.notFound('接口'));
}

module.exports = { errorHandler, notFoundHandler };
