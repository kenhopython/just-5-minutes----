const storage = require('../../utils/storage');
const startStudy = require('../../utils/studyStart');
const { areas, categories, places } = require('../../utils/studyPlaces');
const { recommend } = require('../../utils/studyPlanner');
const { frame, pins } = require('./map');
const durations = [15, 25, 45, 60];

Page({
  data: {
    areas, categories, area: 0, category: 'all', durationIndex: 1,
    durationLabels: durations.map(n => n + ' 分钟'),
    latitude: 22.17, longitude: 113.556, scale: 11,
    markers: [], rows: [], chosen: null, plan: null, hasOrigin: false,
    mapError: false, saving: false
  },

  onLoad() {
    const { windowWidth } = wx.getWindowInfo();
    this.mapWidth = windowWidth * 702 / 750;
    this.mapHeight = Math.max(230, Math.min(380, windowWidth * 530 / 750));
    this.filterPlaces();
  },

  onShow() {
    this.refresh();
    clearInterval(this.interval);
    this.interval = setInterval(() => this.refresh(), 60000);
  },

  onHide() { clearInterval(this.interval); },
  onUnload() { clearInterval(this.interval); },

  filterPlaces() {
    const { area, category } = this.data;
    this.points = places.filter(p => (!area || p.area === area) && (category === 'all' || p.type === category));
    this.selectedId = null;
    this.fit(this.points.length ? this.points : places.filter(p => !area || p.area === area));
  },

  fit(points, minScale = 10) {
    this.setData(frame(points, this.mapWidth, this.mapHeight, minScale));
  },

  suggestion() {
    return recommend({
      places: this.points, origin: this.origin, selectedId: this.selectedId, customTopic: this.customTopic,
      minutes: durations[this.data.durationIndex], schedules: storage.getSchedules(), tasks: storage.getTasks()
    });
  },

  refresh() {
    const { rows, chosen, plan } = this.suggestion();
    this.setData({ rows, chosen, plan, hasOrigin: !!this.origin });
    this.drawPins();
  },

  drawPins() {
    const { chosen, scale } = this.data;
    const result = pins(this.points, Math.floor(scale), chosen && chosen.id, this.origin);
    this.clusters = result.clusters;
    this.setData({ markers: result.markers });
  },

  onArea(e) {
    this.setData({ area: Number(e.detail.value) });
    this.filterPlaces();
    this.refresh();
  },

  onCategory(e) {
    this.setData({ category: e.currentTarget.dataset.key });
    this.filterPlaces();
    this.refresh();
  },

  resetMap() {
    this.setData({ area: 0, category: 'all', mapError: false });
    this.filterPlaces();
    this.refresh();
  },

  zoom(e) {
    const scale = Math.min(19, Math.max(10, Math.round(this.data.scale) + Number(e.currentTarget.dataset.step)));
    this.setData({ scale });
    this.drawPins();
  },

  onRegionChange(e) {
    if (!e.detail || (e.type !== 'end' && e.detail.type !== 'end')) return;
    const { scale, centerLocation } = e.detail;
    if ((e.causedBy || e.detail.causedBy) === 'update') return;
    const changed = scale && Math.floor(scale) !== Math.floor(this.data.scale);
    const patch = {};
    if (scale && scale !== this.data.scale) patch.scale = scale;
    if (centerLocation && (centerLocation.latitude !== this.data.latitude ||
        centerLocation.longitude !== this.data.longitude)) {
      patch.latitude = centerLocation.latitude;
      patch.longitude = centerLocation.longitude;
    }
    if (Object.keys(patch).length) this.setData(patch);
    if (changed) this.drawPins();
  },

  onMarker(e) {
    const id = Number(e.detail.markerId ?? e.markerId);
    const group = this.clusters[id];
    if (group) {
      this.fit(group, Math.max(13, Math.min(19, Math.floor(this.data.scale) + 1)));
      this.drawPins();
    } else if (id !== 99) {
      this.selectPlace(id);
    }
  },

  onPickRow(e) {
    this.selectPlace(Number(e.currentTarget.dataset.id));
    wx.pageScrollTo({ scrollTop: 0, duration: 200 });
  },

  selectPlace(id) {
    const place = this.points.find(p => p.id === id);
    if (!place) return;
    this.selectedId = id;
    this.fit([place], Math.max(16, this.data.scale));
    this.refresh();
  },

  onTapMap(e) {
    const { latitude, longitude } = e.detail;
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return;
    this.origin = { latitude, longitude };
    this.selectedId = null;
    this.refresh();
  },

  clearOrigin() {
    this.origin = null;
    this.selectedId = null;
    this.refresh();
  },

  onMapError() { this.setData({ mapError: true }); },
  retryMap() { this.setData({ mapError: false }); },

  openMap() {
    const { name, latitude, longitude, address } = this.data.chosen;
    wx.openLocation({
      name, latitude, longitude, address, scale: 17,
      fail: () => wx.showModal({
        title: name, content: address, confirmText: '复制地址',
        success: res => { if (res.confirm) wx.setClipboardData({ data: name + ' ' + address }); }
      })
    });
  },

  onDuration(e) {
    this.setData({ durationIndex: Number(e.detail.value) });
    this.refresh();
  },

  editTopic() {
    if (!this.data.plan || this.data.plan.saved) return;
    wx.showModal({
      title: '这次想学什么？',
      editable: true, content: this.data.plan.topic, placeholderText: '留空恢复自动推荐',
      success: res => {
        if (!res.confirm) return;
        this.customTopic = (res.content || '').trim();
        this.refresh();
      }
    });
  },

  savePlan() {
    const { plan, saving } = this.data;
    if (!plan || plan.saved || saving) return;
    const save = () => {
      // 弹窗打开期间时间或日程可能已变动，绝不静默改为另一场。
      const next = this.suggestion().plan;
      if (!next || next.saved || next.date !== plan.date || next.title !== plan.title) {
        this.refresh();
        wx.showToast({ title: '建议已更新，请确认新时段', icon: 'none' });
        return;
      }
      this.setData({ saving: true });
      try {
        const { placeId, topic, start, end, unverified } = plan;
        storage.createScheduleItem({
          title: plan.title, date: plan.date, tagKey: 'review', urgency: 'medium',
          study: { placeId, topic, start, end, unverified }
        });
        this.customTopic = '';
        this.refresh();
        wx.showToast({ title: '已加入日程' });
      } catch (error) {
        wx.showToast({ title: '保存失败，请重试', icon: 'none' });
      } finally {
        this.setData({ saving: false });
      }
    };
    if (plan.unverified) {
      wx.showModal({
        title: '场地开放时间待确认',
        content: '这是自修时间建议。请先向场地确认能否使用，不会为你预订座位。',
        confirmText: '仍然加入', success: r => { if (r.confirm) save(); }
      });
    } else save();
  },

  viewPlan() {
    getApp().globalData.studyDate = this.data.plan.date;
    wx.switchTab({ url: '/pages/tasks/tasks' });
  },

  startFive() {
    startStudy(this.data.plan.topic, '复习');
  },

  showSource() {
    wx.showModal({
      title: '地点与开放时间',
      content: '来源为澳门公共图书馆、教青局、FreeWiFi.MO、咖啡店官网及到访者分享。按澳门时间和常规时段推算，已录入 2026–2027 年图书馆假期。位置仅供参考。\n\n地点坐标含 © OpenStreetMap contributors (ODbL)\nwww.openstreetmap.org/copyright',
      showCancel: false, confirmText: '知道了'
    });
  }
});
