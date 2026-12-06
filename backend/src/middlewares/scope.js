/**
 * 数据范围注入：角色决定能看哪一片。
 * - STUDENT → SELF（查询必须追加 user_id = req.user.id）
 * - MANAGER → RESOURCE（查询必须追加 resource_id IN 绑定列表）
 * - COLLEGE_ADMIN → COLLEGE（不追加资源过滤）
 * 列表接口禁止接受前端传入的 user_id / resource_id 作为过滤依据。
 */
const SCOPE_BY_ROLE = {
  STUDENT: 'SELF',
  MANAGER: 'RESOURCE',
  COLLEGE_ADMIN: 'COLLEGE',
};

function scope(req, _res, next) {
  req.dataScope = req.user ? SCOPE_BY_ROLE[req.user.role] || 'SELF' : null;
  next();
}

/** 断言当前请求只能操作本人数据 */
function assertSelf(req, ownerId) {
  if (req.dataScope === 'SELF' && Number(ownerId) !== Number(req.user.id)) {
    const { AppError } = require('../lib/errors');
    throw new AppError('DATA_FORBIDDEN');
  }
}

module.exports = { scope, assertSelf, SCOPE_BY_ROLE };
