const api = require('../../utils/api');

const STATUS_TEXT = { PENDING: '待审批', APPROVED: '已通过', REJECTED: '已驳回' };
const TYPE_TEXT = { OVER_LONG: '超过 4 小时', COMPENSATION: '补偿预约', CROSS_VENUE: '跨场地借用' };

Page({
  data: { items: [], loading: true, error: '' },

  async onShow() {
    await this.load();
  },

  async load() {
    this.setData({ loading: true, error: '' });
    try {
      await api.login();
      const data = await api.request('/me/approval-requests');
      this.setData({
        items: (data.items || []).map((a) => ({
          ...a,
          status_text: STATUS_TEXT[a.status] || a.status,
          type_text: TYPE_TEXT[a.request_type] || a.request_type,
          time_text: `${a.start_at.slice(5, 16).replace('T', ' ')} ~ ${a.end_at.slice(11, 16)}`,
        })),
        loading: false,
      });
    } catch (err) {
      this.setData({ loading: false, error: err.message || '加载失败' });
    }
  },

  retry() {
    this.load();
  },
});
