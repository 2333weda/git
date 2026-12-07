const api = require('../../utils/api');
const { fmtRange } = require('../../utils/format');

const STATUS_TEXT = {
  PENDING: '待签到',
  CHECKED_IN: '使用中',
  COMPLETED: '已完成',
  CANCELLED: '已取消',
  NO_SHOW: '爽约',
};

Page({
  data: {
    items: [],
    loading: false,
    filter: '',
    statusText: STATUS_TEXT,
    error: '',
  },

  async onShow() {
    this.setData({ loading: true, error: '' });
    try {
      await api.login();
      await this.load();
    } catch (err) {
      this.setData({ loading: false, error: err.message || '登录失败，请检查网络' });
    }
  },

  onFilter(e) {
    this.setData({ filter: e.currentTarget.dataset.status });
    this.load();
  },

  async load() {
    this.setData({ loading: true, error: '' });
    try {
      const data = await api.request('/bookings', { data: { status: this.data.filter } });
      this.setData({
        items: data.items.map((b) => ({
          ...b,
          status_text: STATUS_TEXT[b.status] || b.status,
          time_text: fmtRange(b.start_at, b.end_at),
        })),
      });
    } catch (err) {
      this.setData({ error: err.message || '网络异常，请稍后重试' });
    } finally {
      this.setData({ loading: false });
    }
  },

  retryLoad() {
    this.load();
  },

  goApprovals() {
    wx.navigateTo({ url: '/pages/my-approvals/index' });
  },

  goCheckin(e) {
    wx.navigateTo({ url: `/pages/checkin/index?id=${e.currentTarget.dataset.id}` });
  },

  goAppeal(e) {
    wx.navigateTo({ url: `/pages/appeal/index?id=${e.currentTarget.dataset.id}` });
  },

  async cancel(e) {
    const id = e.currentTarget.dataset.id;
    const res = await new Promise((resolve) =>
      wx.showActionSheet({
        itemList: ['临时有事', '地点变更', '其他'],
        success: (r) => resolve(['TEMPORARY', 'LOCATION_CHANGED', 'OTHER'][r.tapIndex]),
        fail: () => resolve(null),
      }),
    );
    if (!res) return;
    try {
      await api.request(`/bookings/${id}/cancel`, { method: 'POST', data: { reason: res } });
      wx.showToast({ title: '已取消' });
      this.load();
    } catch (err) {
      wx.showToast({ title: err.message, icon: 'none' });
    }
  },

  async finish(e) {
    try {
      await api.request(`/bookings/${e.currentTarget.dataset.id}/finish`, { method: 'POST' });
      wx.showToast({ title: '已结束' });
      this.load();
    } catch (err) {
      wx.showToast({ title: err.message, icon: 'none' });
    }
  },
});
