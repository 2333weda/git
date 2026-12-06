const { verifyToken } = require('../lib/jwt');
const { AppError } = require('../lib/errors');
const { getPool } = require('../db/pool');

/**
 * 解析 Bearer token，挂载 req.user = { id, role, name }。
 * 每次请求校验账号状态，停用后 token 立即失效（M-03）。
 */
async function authRequired(req, _res, next) {
  const header = req.get('Authorization') || '';
  const [scheme, token] = header.split(' ');
  if (scheme !== 'Bearer' || !token) {
    return next(new AppError('UNAUTHENTICATED'));
  }
  let payload;
  try {
    payload = verifyToken(token);
  } catch {
    return next(new AppError('UNAUTHENTICATED'));
  }
  try {
    const [rows] = await getPool().query('SELECT status FROM users WHERE id = ? LIMIT 1', [payload.sub]);
    if (!rows.length) return next(new AppError('UNAUTHENTICATED'));
    if (rows[0].status !== 'ACTIVE') return next(new AppError('TOKEN_DISABLED'));
  } catch {
    return next(new AppError('INTERNAL_ERROR', '登录态校验失败'));
  }
  req.user = { id: Number(payload.sub), role: payload.role, name: payload.name };
  return next();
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
