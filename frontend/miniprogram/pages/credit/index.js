const api = require('../../utils/api');

Page({
  data: {
    credit: null,
    records: [],
    loading: false,
  },

  async onShow() {
    try {
      await api.login();
      this.setData({ loading: true });
      const [credit, records] = await Promise.all([
        api.request('/me/credit'),
        api.request('/me/credit/records', { data: { page_size: 10 } }),
      ]);
      this.setData({ credit, records: records.items });
    } catch (err) {
      wx.showToast({ title: err.message, icon: 'none' });
    } finally {
      this.setData({ loading: false });
    }
  },

  goAppeal() {
    wx.switchTab({ url: '/pages/bookings/index' });
  },
});
