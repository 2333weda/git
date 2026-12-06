const api = require('../../utils/api');

function pad(n) {
  return String(n).padStart(2, '0');
}

function today() {
  const d = new Date(Date.now() + 8 * 3600 * 1000);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

function plusDays(n) {
  const d = new Date(Date.now() + 8 * 3600 * 1000 + n * 86400000);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

Page({
  data: {
    date: today(),
    minDate: today(),
    maxDate: plusDays(14),
    venues: [],
    slots: [],
    selected: null,
    aiQuery: '',
    aiResult: null,
    loading: false,
  },

  async onShow() {
    try {
      await api.login();
      this.setData({ slots: [], selected: null });
      await this.loadVenues();
    } catch (err) {
      wx.showToast({ title: err.message, icon: 'none' });
    }
  },

  onDateChange(e) {
    this.setData({ date: e.detail.value, selected: null, slots: [] });
    this.loadVenues();
  },

  async loadVenues() {
    this.setData({ loading: true });
    try {
      const data = await api.request('/availability', { data: { date: this.data.date } });
      this.setData({ venues: data.venues });
    } catch (err) {
      wx.showToast({ title: err.message, icon: 'none' });
    } finally {
      this.setData({ loading: false });
    }
  },

  async pickVenue(e) {
    const id = e.currentTarget.dataset.id;
    try {
      const data = await api.request('/availability', {
        data: { date: this.data.date, resource_id: id },
      });
      this.setData({ selected: data.venues[0], slots: data.slots });
    } catch (err) {
      wx.showToast({ title: err.message, icon: 'none' });
    }
  },

  onAiInput(e) {
    this.setData({ aiQuery: e.detail.value });
  },

  async askAI() {
    if (!this.data.aiQuery.trim()) {
      wx.showToast({ title: '说说你想找什么样的场地', icon: 'none' });
      return;
    }
    this.setData({ loading: true });
    try {
      const data = await api.request('/ai/find-slot', {
        method: 'POST',
        data: { query: this.data.aiQuery },
      });
      this.setData({
        aiResult: data,
        date: data.parsed.date,
        selected: data.selected_venue,
        slots: data.free_slots.map((s) => ({ ...s, end: this.addHour(s.start) })),
      });
    } catch (err) {
      wx.showToast({ title: err.message, icon: 'none' });
    } finally {
      this.setData({ loading: false });
    }
  },

  addHour(hhmm) {
    const [h, m] = hhmm.split(':').map(Number);
    return `${pad((h + 1) % 24)}:${pad(m)}`;
  },

  onSlotTap(e) {
    const { start, state } = e.currentTarget.dataset;
    if (state !== 'FREE') {
      wx.showToast({ title: state === 'FULL' ? '该时段已被预约' : '该时段场地维护中', icon: 'none' });
      return;
    }
    this.book(start);
  },

  book(start) {
    const venue = this.data.selected;
    if (!venue || !start) return;
    const end = this.addHour(start);
    wx.navigateTo({
      url:
        `/pages/booking/index?resourceId=${venue.id}` +
        `&name=${encodeURIComponent(venue.name)}` +
        `&start=${encodeURIComponent(`${this.data.date}T${start}:00+08:00`)}` +
        `&end=${encodeURIComponent(`${this.data.date}T${end}:00+08:00`)}`,
    });
  },
});
