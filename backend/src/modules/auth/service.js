const bcrypt = require('bcryptjs');
const { config, isProd } = require('../../config');
const { AppError } = require('../../lib/errors');
const { getPool } = require('../../db/pool');
const { signToken } = require('../../lib/jwt');
const { toApiTime } = require('../../lib/time');

const TOKEN_TTL_SECONDS = 7200;

function maskPhone(phone) {
  if (!phone) return null;
  return phone.length < 7 ? phone : `${phone.slice(0, 3)}****${phone.slice(-4)}`;
}

function profile(user) {
  return {
    id: user.id,
    name: user.name,
    student_no: user.studentNo,
    role: user.role,
    credit_score: user.creditScore,
    phone_masked: maskPhone(user.phone),
  };
}

async function findById(id) {
  const [rows] = await getPool().query(
    `SELECT id, name, student_no AS studentNo, role, status, credit_score AS creditScore, phone, openid
       FROM users WHERE id = ? LIMIT 1`,
    [id],
  );
  return rows[0] || null;
}

async function findByAccount(account) {
  const [rows] = await getPool().query(
    `SELECT id, name, student_no AS studentNo, role, status, credit_score AS creditScore, phone,
            password_hash AS passwordHash
       FROM users WHERE student_no = ? LIMIT 1`,
    [String(account)],
  );
  return rows[0] || null;
}

async function findByOpenid(openid) {
  const [rows] = await getPool().query(
    `SELECT id, name, student_no AS studentNo, role, status, credit_score AS creditScore, phone
       FROM users WHERE openid = ? LIMIT 1`,
    [openid],
  );
  return rows[0] || null;
}

async function touchLogin(id) {
  await getPool().query('UPDATE users SET last_login_at = NOW() WHERE id = ?', [id]);
}

function issue(user) {
  return {
    access_token: signToken({ id: user.id, role: user.role, name: user.name }),
    expires_in: TOKEN_TTL_SECONDS,
    user: profile(user),
  };
}

/** 管理端账密登录：账号为学号/工号，仅 MANAGER 与 COLLEGE_ADMIN 可登录后台 */
async function adminLogin(account, password) {
  const user = await findByAccount(account);
  if (!user || !user.passwordHash) throw new AppError('UNAUTHENTICATED', '账号或密码错误');
  if (user.status !== 'ACTIVE') throw new AppError('TOKEN_DISABLED');
  const ok = await bcrypt.compare(String(password), user.passwordHash);
  if (!ok) throw new AppError('UNAUTHENTICATED', '账号或密码错误');
  if (user.role === 'STUDENT') throw new AppError('ROLE_FORBIDDEN', '学生账号请使用小程序登录');
  await touchLogin(user.id);
  return issue(user);
}

/**
 * 小程序登录：code → openid。
 * 未配置 AppID 时，允许 code 形如 `dev:<userId>` 的开发兜底（仅非生产环境）。
 */
async function wxLogin(code) {
  const raw = String(code || '');
  if (!raw) throw AppError.validation([{ path: 'code', message: 'code 不能为空' }]);

  if (raw.startsWith('dev:')) {
    // 生产环境默认关闭；演示环境可显式开启 ALLOW_DEV_LOGIN=true
    if (isProd && process.env.ALLOW_DEV_LOGIN !== 'true') throw new AppError('UNAUTHENTICATED');
    const user = await findById(Number(raw.slice(4)));
    if (!user) throw new AppError('UNAUTHENTICATED', '开发账号不存在');
    if (user.status !== 'ACTIVE') throw new AppError('TOKEN_DISABLED');
    await touchLogin(user.id);
    return issue(user);
  }

  if (!config.wx.appid || !config.wx.secret) {
    throw AppError.notImplemented('微信登录（未配置 WX_APPID / WX_SECRET）');
  }

  const url =
    'https://api.weixin.qq.com/sns/jscode2session' +
    `?appid=${encodeURIComponent(config.wx.appid)}` +
    `&secret=${encodeURIComponent(config.wx.secret)}` +
    `&js_code=${encodeURIComponent(raw)}&grant_type=authorization_code`;

  let payload;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(5000) });
    payload = await res.json();
  } catch (err) {
    throw new AppError('INTERNAL_ERROR', '微信服务不可用', undefined, err);
  }
  if (!payload.openid) throw new AppError('UNAUTHENTICATED', payload.errmsg || '微信登录失败');

  let user = await findByOpenid(payload.openid);
  if (!user) {
    const [result] = await getPool().query(
      `INSERT INTO users (openid, name, role, status, credit_score) VALUES (?, '微信用户', 'STUDENT', 'ACTIVE', 100)`,
      [payload.openid],
    );
    user = await findById(result.insertId);
  }
  if (user.status !== 'ACTIVE') throw new AppError('TOKEN_DISABLED');
  await touchLogin(user.id);
  return issue(user);
}

/** 刷新：从有效 token 重新签发 */
async function refresh(userId) {
  const user = await findById(userId);
  if (!user) throw new AppError('UNAUTHENTICATED');
  if (user.status !== 'ACTIVE') throw new AppError('TOKEN_DISABLED');
  return issue(user);
}

/** 当前用户资料（含停权截止时间） */
async function me(userId) {
  const user = await findById(userId);
  if (!user) throw AppError.notFound('用户');
  const [rows] = await getPool().query(
    `SELECT end_at AS endAt FROM suspensions
      WHERE user_id = ? AND status = 'ACTIVE' AND end_at > NOW() LIMIT 1`,
    [userId],
  );
  return {
    ...profile(user),
    suspended_until: rows[0] ? toApiTime(rows[0].endAt) : null,
  };
}

module.exports = { adminLogin, wxLogin, refresh, me, maskPhone, profile };
