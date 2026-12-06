const api = require('./utils/api');

App({
  globalData: {
    user: null,
  },

  async onLaunch() {
    try {
      await api.login();
      this.globalData.user = wx.getStorageSync('zy_user') || null;
    } catch (err) {
      wx.showToast({ title: '登录失败：' + err.message, icon: 'none' });
    }
  },
});
