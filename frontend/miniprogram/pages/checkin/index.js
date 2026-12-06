const api = require('../../utils/api');

Page({
  data: {
    bookingId: 0,
    token: '',
    loading: false,
  },

  onLoad(options) {
    this.setData({ bookingId: Number(options.id || 0) });
  },

  onToken(e) {
    this.setData({ token: e.detail.value });
  },

  scan() {
    wx.scanCode({
      success: (res) => this.setData({ token: res.result || '' }),
      fail: () => wx.showToast({ title: '未识别到签到码', icon: 'none' }),
    });
  },

  async submit() {
    const { bookingId, token } = this.data;
    if (!bookingId) return wx.showToast({ title: '预约信息缺失', icon: 'none' });
    if (!token) return wx.showToast({ title: '请扫描场地二维码或输入签到码', icon: 'none' });

    this.setData({ loading: true });
    try {
      const data = await api.request(`/bookings/${bookingId}/checkin`, {
        method: 'POST',
        data: { venue_token: token },
      });
      wx.showModal({
        title: '签到成功',
        content: `${data.resource ? data.resource.name : ''} ${data.checked_in_at ? data.checked_in_at.slice(11, 16) : ''}`,
        showCancel: false,
        success: () => wx.switchTab({ url: '/pages/bookings/index' }),
      });
    } catch (err) {
      wx.showModal({ title: '签到失败', content: err.message, showCancel: false });
    } finally {
      this.setData({ loading: false });
    }
  },
});
