const api = require('../../utils/api');

Page({
  data: {
    bookingId: 0,
    content: '',
    loading: false,
  },

  onLoad(options) {
    this.setData({ bookingId: Number(options.id || 0) });
  },

  onInput(e) {
    this.setData({ content: e.detail.value });
  },

  async submit() {
    const { bookingId, content } = this.data;
    if (!content.trim()) return wx.showToast({ title: '请填写申诉说明', icon: 'none' });
    this.setData({ loading: true });
    try {
      const data = await api.request(`/bookings/${bookingId}/appeals`, {
        method: 'POST',
        data: { content },
      });
      wx.showModal({
        title: '申诉已提交',
        content: `受理编号 ${data.id}，请在 3 个工作日内等待审核结果。`,
        showCancel: false,
        success: () => wx.switchTab({ url: '/pages/bookings/index' }),
      });
    } catch (err) {
      wx.showModal({ title: '提交失败', content: err.message, showCancel: false });
    } finally {
      this.setData({ loading: false });
    }
  },
});
