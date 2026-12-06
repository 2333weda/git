const { ERROR_CODES } = require('../config/errors');

/** 业务异常：携带错误码、HTTP 状态与可选 details */
class AppError extends Error {
  constructor(code, message, details, cause) {
    const meta = ERROR_CODES[code] || ERROR_CODES.INTERNAL_ERROR;
    super(message || meta.message);
    this.name = 'AppError';
    this.code = ERROR_CODES[code] ? code : 'INTERNAL_ERROR';
    this.httpStatus = meta.http;
    this.details = details;
    if (cause) this.cause = cause;
  }

  static notFound(what = '资源') {
    return new AppError('NOT_FOUND', `${what}不存在`);
  }

  static validation(details) {
    return new AppError('VALIDATION_ERROR', '参数不合法', details);
  }

  static notImplemented(what = '') {
    return new AppError('NOT_IMPLEMENTED', what ? `${what}尚未实现` : undefined);
  }
}

module.exports = { AppError };
