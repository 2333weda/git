const api = require('../../utils/api');
const { fmtRange } = require('../../utils/format');

Page({
  data: {
    resourceId: 0,
    name: '',
    start: '',
    end: '',
    timeText: '',
    headcount: 1,
    remark: '',
    loading: false,
  },

  onLoad(options) {
    const start = decodeURIComponent(options.start || '');
    const end = decodeURIComponent(options.end || '');
    this.setData({
      resourceId: Number(options.resourceId || 0),
      name: decodeURIComponent(options.name || ''),
      start,
      end,
      timeText: fmtRange(start, end),
    });
  },

  onHeadcount(e) {
    this.setData({ headcount: Math.max(1, Math.min(20, this.data.headcount + Number(e.currentTarget.dataset.delta))) });
  },

  onRemark(e) {
    this.setData({ remark: e.detail.value });
  },

  async submit() {
    const { resourceId, start, end, headcount, remark } = this.data;
    if (!resourceId) return wx.showToast({ title: '场地信息缺失', icon: 'none' });
    this.setData({ loading: true });
    try {
      const booking = await api.request('/bookings', {
        method: 'POST',
        data: { resource_id: resourceId, start_at: start, end_at: end, headcount, remark },
      });
      wx.showModal({
        title: '预约成功',
        content: `预约号 ${booking.booking_no}\n请在 ${booking.checkin_deadline ? booking.checkin_deadline.slice(11, 16) : '开始后 15 分钟内'} 前签到`,
        showCancel: false,
        success: () => wx.switchTab({ url: '/pages/bookings/index' }),
      });
    } catch (err) {
      wx.showModal({ title: '预约失败', content: err.message, showCancel: false });
    } finally {
      this.setData({ loading: false });
    }
  },
});
