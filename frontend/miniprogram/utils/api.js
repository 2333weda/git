// 本地开发者工具：走本机后端（现场答辩不依赖外网）；手机真机：走公网服务器
function resolveBase() {
  if (typeof process !== 'undefined' && process.env && process.env.MP_API_BASE) return process.env.MP_API_BASE;
  try {
    if (typeof wx !== 'undefined' && wx.getSystemInfoSync && wx.getSystemInfoSync().platform === 'devtools') {
      return 'http://127.0.0.1:3000/api/v1';
    }
  } catch (e) { /* 忽略，按真机处理 */ }
  return 'http://193.112.210.172/api/v1';
}
const BASE = resolveBase();
// 真机预览时把上面的 IP 改成电脑局域网地址（ipconfig 查看），并保证手机与电脑同一 Wi-Fi。
// 公网部署后改成 https://你的域名/api/v1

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
      timeout: 8000,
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
        const msg = e.errMsg && e.errMsg.indexOf('timeout') >= 0 ? '请求超时，请检查手机与电脑是否同一 Wi-Fi' : (e.errMsg || '网络错误');
        reject(new Error(msg));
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
