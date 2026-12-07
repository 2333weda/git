const api = require('../../utils/api');

function pad(n) {
  return String(n).padStart(2, '0');
}

function today(offset = 0) {
  const d = new Date(Date.now() + 8 * 3600 * 1000 + offset * 86400000);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

const TYPES = [
  { value: 'OVER_LONG', label: '超过 4 小时' },
  { value: 'COMPENSATION', label: '补偿预约' },
  { value: 'CROSS_VENUE', label: '跨场地借用' },
];

Page({
  data: {
    resourceId: 0,
    name: '',
    date: today(1),
    minDate: today(0),
    maxDate: today(14),
    start: '18:00',
    end: '21:00',
    typeIndex: 0,
    types: TYPES,
    reason: '',
    loading: false,
    error: '',
  },

  onLoad(options) {
    this.setData({
      resourceId: Number(options.resourceId || 0),
      name: decodeURIComponent(options.name || ''),
      date: decodeURIComponent(options.date || today(1)),
    });
  },

  onDate(e) {
    this.setData({ date: e.detail.value });
  },
  onStart(e) {
    this.setData({ start: e.detail.value });
  },
  onEnd(e) {
    this.setData({ end: e.detail.value });
  },
  onType(e) {
    this.setData({ typeIndex: Number(e.detail.value) });
  },
  onReason(e) {
    this.setData({ reason: e.detail.value });
  },

  async submit() {
    const { resourceId, date, start, end, typeIndex, types, reason } = this.data;
    if (!reason.trim()) return wx.showToast({ title: '请填写申请理由', icon: 'none' });
    if (end <= start) return wx.showToast({ title: '结束时间须晚于开始时间', icon: 'none' });

    this.setData({ loading: true, error: '' });
    try {
      const data = await api.request('/approval-requests', {
        method: 'POST',
        data: {
          resource_id: resourceId || null,
          start_at: `${date}T${start}:00+08:00`,
          end_at: `${date}T${end}:00+08:00`,
          request_type: types[typeIndex].value,
          reason: reason.trim(),
        },
      });
      wx.showModal({
        title: '申请已提交',
        content: `审批单号 ${data.id}，等待管理员审批`,
        showCancel: false,
        success: () => wx.switchTab({ url: '/pages/bookings/index' }),
      });
    } catch (err) {
      this.setData({ error: err.message || '提交失败' });
    } finally {
      this.setData({ loading: false });
    }
  },
});
