/**
 * 统一错误码表：与需求说明书表 3-2、docs/api/接口契约.md 第 1.3 节严格一致。
 * 新增错误码必须先改文档。
 */
const ERROR_CODES = {
  // 认证与权限
  UNAUTHENTICATED: { http: 401, message: '请先登录' },
  TOKEN_DISABLED: { http: 401, message: '账号已停用，请联系学院管理员' },
  ROLE_FORBIDDEN: { http: 403, message: '当前角色无权执行该操作' },
  DATA_FORBIDDEN: { http: 403, message: '无权访问他人数据' },
  SCOPE_DENIED: { http: 403, message: '无权操作该场地' },
  SUSPENDED: { http: 403, message: '已暂停预约，可在信用分页申诉' },

  // 预约约束 C-01 ~ C-10
  WINDOW_EXCEEDED: { http: 400, message: '超出可预约窗口' },
  DURATION_EXCEEDED: { http: 400, message: '单次最长 4 小时' },
  SLOT_ALIGN_INVALID: { http: 400, message: '时间须为 30 分钟整数倍' },
  TIME_INVALID: { http: 400, message: '时间顺序不合法' },
  SLOT_CONFLICT: { http: 409, message: '该时段已被预约' },
  GAP_REQUIRED: { http: 409, message: '与前后预约需间隔 20 分钟' },
  SLOT_TAKEN: { http: 409, message: '该时段刚被他人约走，请重新选择' },
  MAINTENANCE_WINDOW: { http: 409, message: '该时段场地维护中' },
  STATE_INVALID: { http: 409, message: '当前预约状态不允许该操作' },

  // 通用
  VALIDATION_ERROR: { http: 422, message: '参数不合法' },
  NOT_FOUND: { http: 404, message: '资源不存在' },
  RATE_LIMITED: { http: 429, message: '操作过于频繁' },
  NOT_IMPLEMENTED: { http: 501, message: '功能尚未实现' },
  INTERNAL_ERROR: { http: 500, message: '服务端异常' },
};

module.exports = { ERROR_CODES };
