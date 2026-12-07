const api = require('../../utils/api');
const { fmtRange } = require('../../utils/format');

function pad(n) {
  return String(n).padStart(2, '0');
}

function toMinutes(hhmm) {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

function toTime(minutes) {
  return `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;
}

Page({
  data: {
    resourceId: 0,
    name: '',
    date: '',
    start: '',
    durationMinutes: 60,
    maxMinutes: 60,
    options: [],
    end: '',
    timeText: '',
    headcount: 1,
    remark: '',
    loading: false,
    loadingSlots: true,
    error: '',
  },

  onLoad(options) {
    this.setData({
      resourceId: Number(options.resourceId || 0),
      name: decodeURIComponent(options.name || ''),
      date: decodeURIComponent(options.date || ''),
      start: decodeURIComponent(options.start || ''),
    });
    this.loadFreeRange();
  },

  /** 读取当天该场地的空闲时隙，算出从起点开始最多能连续约多久（上限 4 小时） */
  async loadFreeRange() {
    this.setData({ loadingSlots: true, error: '' });
    try {
      await api.login();
      const data = await api.request('/availability', {
        data: { date: this.data.date, resource_id: this.data.resourceId },
      });
      const slots = data.slots || [];
      const startMin = toMinutes(this.data.start);
      let free = 0;
      for (let m = startMin; m < startMin + 240; m += 30) {
        const slot = slots.find((s) => s.start === toTime(m));
        if (!slot || slot.state !== 'FREE') break;
        free += 30;
      }
      const maxMinutes = Math.max(30, free);
      const options = [];
      for (let m = 30; m <= maxMinutes; m += 30) options.push(m);
      const durationMinutes = options.includes(60) ? 60 : options[0];
      this.setData({ maxMinutes, options, durationMinutes });
      this.updateEnd(durationMinutes, options);
    } catch (err) {
      this.setData({ error: err.message || '读取可约时段失败' });
    } finally {
      this.setData({ loadingSlots: false });
    }
  },

  pickDuration(e) {
    const value = Number(e.currentTarget.dataset.value);
    this.updateEnd(value, this.data.options);
  },

  updateEnd(durationMinutes, options = this.data.options) {
    const startMin = toMinutes(this.data.start);
    const end = toTime(startMin + durationMinutes);
    const startIso = `${this.data.date}T${this.data.start}:00+08:00`;
    const endIso = `${this.data.date}T${end}:00+08:00`;
    this.setData({
      durationMinutes,
      end,
      timeText: fmtRange(startIso, endIso),
      options,
    });
  },

  goApproval() {
    wx.navigateTo({
      url:
        `/pages/approval/index?resourceId=${this.data.resourceId}` +
        `&name=${encodeURIComponent(this.data.name)}` +
        `&date=${this.data.date}`,
    });
  },

  onHeadcount(e) {
    this.setData({
      headcount: Math.max(1, Math.min(20, this.data.headcount + Number(e.currentTarget.dataset.delta))),
    });
  },

  onRemark(e) {
    this.setData({ remark: e.detail.value });
  },

  async submit() {
    const { resourceId, date, start, end, headcount, remark, loading } = this.data;
    if (loading) return;
    if (!resourceId || !start || !end) return wx.showToast({ title: '时段信息缺失', icon: 'none' });
    this.setData({ loading: true });
    try {
      const booking = await api.request('/bookings', {
        method: 'POST',
        data: {
          resource_id: resourceId,
          start_at: `${date}T${start}:00+08:00`,
          end_at: `${date}T${end}:00+08:00`,
          headcount,
          remark,
        },
      });
      wx.showModal({
        title: '预约成功',
        content: `预约号 ${booking.booking_no}\n${this.data.timeText}\n请在开始后 15 分钟内签到`,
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
