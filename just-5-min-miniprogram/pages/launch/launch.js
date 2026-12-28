const ui = require('../../utils/ui');
Page({
  data: { title: '', ready: false, top: 54, right: 18, hidden:false },
  onShow() {
    const app = getApp();
    if (this.visibleOnce && !this.openedEditor) return;
    if (app.globalData.launchShown) {
      // 从编辑页返回的转场中直接 switchTab 会被微信忽略。
      this.setData({ hidden:true });
      clearTimeout(this.backTimer);
      this.backTimer = setTimeout(() => this.leave(),280);
      return;
    }
    this.visibleOnce = true;
    app.globalData.launchShown = true;
    const menu = wx.getMenuButtonBoundingClientRect();
    this.setData({ top: menu.bottom + 4, right: Math.max(12, wx.getWindowInfo().windowWidth - menu.right) });
  },
  onHide() {
    clearTimeout(this.backTimer);
    if (this.openedEditor) this.setData({ hidden:true });
  },
  onUnload() { clearTimeout(this.backTimer); },
  leave() {
    const url = '/pages/schedule/schedule';
    wx.switchTab({ url, fail:() => wx.reLaunch({ url }) });
  },
  input(e) {
    this.setData({ title: e.detail.value, ready: !!e.detail.value.trim() });
  },
  next() {
    const title = this.data.title.trim();
    if (title && !this.openedEditor) {
      this.openedEditor = true;
      wx.navigateTo({
        url:ui.editPath('tasks',{ title }),
        fail:() => { this.openedEditor = false; ui.toast('请再试一次'); }
      });
    }
  }
});
