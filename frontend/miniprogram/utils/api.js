const BASE = 'http://127.0.0.1:3000/api/v1';

function request(path, options = {}) {
  const { method = 'GET', data, auth = true } = options;
  return new Promise((resolve, reject) => {
    const header = { 'Content-Type': 'application/json' };
    const token = wx.getStorageSync('zy_token');
    if (auth && token) header.Authorization = `Bearer ${token}`;

    wx.request({
      url: BASE + path,
      method,
      data,
      header,
      success(res) {
        const body = res.data || {};
        if (res.statusCode >= 200 && res.statusCode < 300) {
          resolve(body.data);
          return;
        }
        const err = new Error((body.error && body.error.message) || '请求失败');
        err.code = body.error && body.error.code;
        err.status = res.statusCode;
        if (res.statusCode === 401) wx.removeStorageSync('zy_token');
        reject(err);
      },
      fail(e) {
        reject(new Error(e.errMsg || '网络错误'));
      },
    });
  });
}

function wxCode() {
  return new Promise((resolve) => {
    wx.login({
      success: (r) => resolve(r.code || ''),
      fail: () => resolve(''),
    });
  });
}

/** 登录：微信 code → token；后端未配置 AppID 时回退 dev:1（仅供开发） */
async function login() {
  const cached = wx.getStorageSync('zy_token');
  if (cached) return cached;

  const code = (await wxCode()) || 'dev:1';
  let data;
  try {
    data = await request('/auth/login', { method: 'POST', data: { code }, auth: false });
  } catch (err) {
    if (err.status === 501 || err.code === 'NOT_IMPLEMENTED') {
      data = await request('/auth/login', { method: 'POST', data: { code: 'dev:1' }, auth: false });
    } else {
      throw err;
    }
  }
  wx.setStorageSync('zy_token', data.access_token);
  wx.setStorageSync('zy_user', data.user);
  return data.access_token;
}

function logout() {
  wx.removeStorageSync('zy_token');
  wx.removeStorageSync('zy_user');
}

module.exports = { request, login, logout, BASE };
