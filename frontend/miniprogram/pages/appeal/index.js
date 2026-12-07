const api = require('../../utils/api');

Page({
  data: {
    bookingId: 0,
    content: '',
    images: [],
    previews: [],
    uploading: false,
    loading: false,
  },

  onLoad(options) {
    this.setData({ bookingId: Number(options.id || 0) });
  },

  onInput(e) {
    this.setData({ content: e.detail.value });
  },

  /** 选图 → 读 base64 → 上传到服务端，返回对象 key */
  chooseImages() {
    const remain = 3 - this.data.images.length;
    if (remain <= 0) return wx.showToast({ title: '最多 3 张', icon: 'none' });
    wx.chooseImage({
      count: remain,
      sizeType: ['compressed'],
      sourceType: ['album', 'camera'],
      success: (res) => this.uploadAll(res.tempFilePaths || []),
    });
  },

  async uploadAll(paths) {
    if (!paths.length) return;
    this.setData({ uploading: true });
    try {
      for (const filePath of paths) {
        const contentType = /\.png$/i.test(filePath) ? 'image/png' : 'image/jpeg';
        const base64 = await this.readBase64(filePath);
        const data = await api.request('/files/upload', {
          method: 'POST',
          data: { content_type: contentType, base64 },
        });
        this.setData({
          images: [...this.data.images, data.key],
          previews: [...this.data.previews, filePath],
        });
      }
    } catch (err) {
      wx.showToast({ title: err.message || '上传失败', icon: 'none' });
    } finally {
      this.setData({ uploading: false });
    }
  },

  readBase64(filePath) {
    return new Promise((resolve, reject) => {
      wx.getFileSystemManager().readFile({
        filePath,
        encoding: 'base64',
        success: (r) => resolve(r.data),
        fail: (e) => reject(new Error(e.errMsg || '读取图片失败')),
      });
    });
  },

  removeImage(e) {
    const index = Number(e.currentTarget.dataset.index);
    const images = this.data.images.filter((_, i) => i !== index);
    const previews = this.data.previews.filter((_, i) => i !== index);
    this.setData({ images, previews });
  },

  async submit() {
    const { bookingId, content, images } = this.data;
    if (!content.trim()) return wx.showToast({ title: '请填写申诉说明', icon: 'none' });
    this.setData({ loading: true });
    try {
      const data = await api.request(`/bookings/${bookingId}/appeals`, {
        method: 'POST',
        data: { content, images },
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
