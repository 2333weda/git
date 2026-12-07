const api = require('../../utils/api');

Page({
  data: {
    credit: null,
    records: [],
    loading: true,
    error: '',
  },

  async onShow() {
    await this.load();
  },

  async load() {
    this.setData({ loading: true, error: '' });
    try {
      await api.login();
      const [credit, records] = await Promise.all([
        api.request('/me/credit'),
        api.request('/me/credit/records', { data: { page_size: 10 } }),
      ]);
      this.setData({ credit, records: records.items, loading: false });
    } catch (err) {
      this.setData({
        loading: false,
        error: err.message || '网络异常，请稍后重试',
      });
    }
  },

  retry() {
    this.load();
  },
});
