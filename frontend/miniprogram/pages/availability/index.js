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
    candidates: [],
    followup: null,
    parsedText: '',
    error: '',
    apiBase: api.BASE,
    loading: false,
  },

  async onShow() {
    this.setData({ loading: true, error: '' });
    try {
      await api.login();
      this.setData({ slots: [], selected: null, candidates: [], followup: null });
      await this.loadVenues();
    } catch (err) {
      this.setData({ error: err.message || '登录失败，请检查网络' });
    } finally {
      this.setData({ loading: false });
    }
  },

  onDateChange(e) {
    this.setData({ date: e.detail.value, selected: null, slots: [], candidates: [], followup: null });
    this.loadVenues();
  },

  async loadVenues() {
    this.setData({ loading: true, error: '' });
    try {
      const data = await api.request('/availability', { data: { date: this.data.date } });
      this.setData({ venues: data.venues });
    } catch (err) {
      this.setData({ error: err.message || '网络异常，请检查手机与电脑是否在同一 Wi-Fi' });
    } finally {
      this.setData({ loading: false });
    }
  },

  retryLoad() {
    this.onShow();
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

  askAI() {
    if (!this.data.aiQuery.trim()) {
      wx.showToast({ title: '说说你想找什么样的场地', icon: 'none' });
      return;
    }
    this.runAI({ query: this.data.aiQuery });
  },

  /** 调用 AI 找位；追问时带上 sessionId 继续 */
  async runAI(payload) {
    this.setData({ loading: true });
    try {
      const data = await api.request('/ai/find-slot', { method: 'POST', data: payload });
      const rawOptions = data.options || [];
      const field = data.field || (typeof rawOptions[0] === 'number' ? 'duration' : 'start');
      const followup = data.needs_followup
        ? {
            sessionId: data.session_id,
            question: data.question,
            field,
            options: rawOptions.map((v) => ({
              value: v,
              label:
                field === 'duration' ? `${v / 60} 小时` : field === 'headcount' ? `${v} 人` : String(v),
            })),
          }
        : null;
      const parsed = data.parsed || {};
      const parsedText = parsed.date
        ? `${parsed.date} ${parsed.start || '全天'}${parsed.end ? '～' + parsed.end : ''} · ${parsed.headcount || '-'} 人`
        : '';
      this.setData({
        aiResult: data,
        parsedText,
        candidates: data.candidates || [],
        followup,
        date: data.parsed && data.parsed.date ? data.parsed.date : this.data.date,
      });
      if (data.candidates && data.candidates.length) {
        this.selectCandidateAt(0);
      }
    } catch (err) {
      wx.showToast({ title: err.message, icon: 'none' });
    } finally {
      this.setData({ loading: false });
    }
  },

  /** 回答追问：选时长或选开始时间 */
  answerFollowup(e) {
    const { value } = e.currentTarget.dataset;
    const { followup } = this.data;
    if (!followup) return;
    const payload = { sessionId: followup.sessionId };
    if (followup.field === 'duration') payload.durationMinutes = Number(value);
    else if (followup.field === 'headcount') payload.headcount = Number(value);
    else payload.start = value;
    this.runAI(payload);
  },

  selectCandidateAt(index) {
    const candidate = this.data.candidates[index];
    if (!candidate) return;
    this.setData({
      selected: candidate.venue,
      slots: candidate.slots.map((s) => ({ ...s, end: s.end || this.addHalfHour(s.start) })),
    });
  },

  pickCandidate(e) {
    this.selectCandidateAt(Number(e.currentTarget.dataset.index));
  },

  addHalfHour(hhmm) {
    const [h, m] = hhmm.split(':').map(Number);
    const total = h * 60 + m + 30;
    return `${pad(Math.floor(total / 60))}:${pad(total % 60)}`;
  },

  onSlotTap(e) {
    const { start, state } = e.currentTarget.dataset;
    if (state === 'PAST') {
      wx.showToast({ title: '该时段已过，请选择更晚的时段', icon: 'none' });
      return;
    }
    if (state !== 'FREE') {
      wx.showToast({ title: state === 'FULL' ? '该时段已被预约' : '该时段场地维护中', icon: 'none' });
      return;
    }
    this.book(start);
  },

  /** 只带开始时间，时长在订单页选择（30 分钟 ~ 4 小时） */
  book(start) {
    const venue = this.data.selected;
    if (!venue || !start) return;
    wx.navigateTo({
      url:
        `/pages/booking/index?resourceId=${venue.id}` +
        `&name=${encodeURIComponent(venue.name)}` +
        `&date=${this.data.date}` +
        `&start=${start}`,
    });
  },
});
