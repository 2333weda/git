const { verifyToken } = require('../lib/jwt');
const { AppError } = require('../lib/errors');

/**
 * 解析 Bearer token，挂载 req.user = { id, role, name }。
 * 角色与数据范围只信任 token 中的声明，不接受请求体传入。
 */
function authRequired(req, _res, next) {
  const header = req.get('Authorization') || '';
  const [scheme, token] = header.split(' ');
  if (scheme !== 'Bearer' || !token) {
    return next(new AppError('UNAUTHENTICATED'));
  }
  try {
    const payload = verifyToken(token);
    req.user = { id: Number(payload.sub), role: payload.role, name: payload.name };
    return next();
  } catch {
    return next(new AppError('UNAUTHENTICATED'));
  }
}

/** 限定角色，例如 requireRole('MANAGER', 'COLLEGE_ADMIN') */
function requireRole(...roles) {
  return (req, _res, next) => {
    if (!req.user) return next(new AppError('UNAUTHENTICATED'));
    if (!roles.includes(req.user.role)) return next(new AppError('ROLE_FORBIDDEN'));
    return next();
  };
}

module.exports = { authRequired, requireRole };
