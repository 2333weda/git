const { AppError } = require('../lib/errors');

/**
 * zod 校验中间件：校验失败统一转 422 VALIDATION_ERROR，
 * 并把解析后的值写回 req.validated。
 */
function validate(schema, source = 'body') {
  return (req, _res, next) => {
    const result = schema.safeParse(req[source] ?? {});
    if (!result.success) {
      const details = result.error.issues.map((i) => ({
        path: i.path.join('.'),
        message: i.message,
      }));
      return next(new AppError('VALIDATION_ERROR', undefined, { fields: details }));
    }
    req.validated = result.data;
    return next();
  };
}

module.exports = { validate };
