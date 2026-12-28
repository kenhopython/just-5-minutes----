const store = require('../../utils/storage');
const firebase = require('../../utils/firebase');
const insights = require('../../utils/insights');
const ui = require('../../utils/ui');
const { AI_CONFIG } = require('../../utils/breakdown');

Page({
  data: {
    settings:{}, board:{ stats:{} }, profile:{}, sheet:'', loading:false, syncing:false,
    avatar:'小五', nickname:'', avatars:['小五','🌱','☀️','🐈','🌙'], tips:insights.tips,
    report:{ lines:[] }, expanded:false, tipIndex:-1, connected:false, focus:false
  },
  onShow() { this.refreshFromStorage(); },
  refreshFromStorage() {
    this.setData({ settings:store.getSettings(), profile:store.getProfile(), board:insights.dashboard(),
      connected:firebase.isEnabled(), useAI:!!(AI_CONFIG.enabled && AI_CONFIG.analysisEndpoint) });
  },
  show(e) {
    const sheet = e.currentTarget.dataset.name;
    this.setData({ sheet, nickname:this.data.settings.nickname, avatar:this.data.settings.avatar, tipIndex:-1 });
    if (sheet === 'profile') wx.nextTick(() => this.setData({ focus:true }));
    if (sheet === 'tips') insights.getTips().then(tips => this.setData({ tips }));
  },
  hide() { this.setData({ sheet:'', focus:false }); },
  noop() {},
  rename(e) { this.setData({ nickname:e.detail.value }); },
  avatar(e) { this.setData({ avatar:e.currentTarget.dataset.value }); },
  saveProfile() {
    const nickname = this.data.nickname.trim();
    if (!nickname) return ui.toast('请输入昵称');
    store.updateSettings({ nickname, avatar:this.data.avatar });
    this.hide();
    this.refreshFromStorage();
  },
  async analyze() {
    if (this.data.loading) return;
    this.setData({ sheet:'report', loading:true });
    const report = await insights.analyze(this.data.board);
    this.setData({ report, loading:false });
  },
  expand() { this.setData({ expanded:!this.data.expanded }); },
  tip(e) {
    const i = Number(e.currentTarget.dataset.index);
    this.setData({ tipIndex:this.data.tipIndex === i ? -1 : i });
  },
  manage(e) {
    const name = e.currentTarget.dataset.name;
    wx.navigateTo({ url:'/pages/' + name + '/' + name });
  },
  remind(e) {
    store.updateSettings({ reminders:e.detail.value, hiddenReminders:[] });
    this.refreshFromStorage();
  },
  async sync() {
    if (this.data.syncing) return;
    if (!firebase.isEnabled()) return ui.toast('未配置 Firebase，数据保存在本机');
    this.setData({ syncing:true });
    const ok = await store.syncFromFirebase();
    this.setData({ syncing:false });
    this.refreshFromStorage();
    ui.toast(ok ? '同步完成' : '未同步，请稍后重试');
  },
  reset(e) {
    const demo = e.currentTarget.dataset.mode === 'demo';
    const scope = this.data.connected ? '本机和云端' : '本机';
    ui.confirm(demo ? '载入演示数据？' : '清空数据？',
      '这会' + (demo ? '替换' : '清除') + scope + '的记录、联系人和个人设置，无法撤销。',
      demo ? '替换' : '清空', () => {
        store.replaceData(demo);
        getApp().setActiveTaskId('');
        this.refreshFromStorage();
        this.hide();
        ui.toast(demo ? '已载入演示' : '已清空');
      });
  }
});
