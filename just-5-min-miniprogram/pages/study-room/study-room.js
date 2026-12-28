const storage = require('../../utils/storage');
const ui = require('../../utils/ui');
const { areas, categories } = require('../../utils/studyPlaces');
const { macauTime, opening, describeHours, distance, describeDistance, clock } = require('../../utils/studyPlanner');
const { frame, pins } = require('./map');
const local = require('./local-map');


Page({
  data: {
    areas, categories, area: 0, category: 'all', date:'', time:'', today:'',
    related:[],
    latitude: 22.17, longitude: 113.556, scale: 11,
    markers: [], rows: [], chosen: null, hasOrigin: false,
    online:false, localPins:[], chart:null
  },

  onLoad() {
    const { windowWidth } = wx.getWindowInfo();
    this.mapWidth = windowWidth * 702 / 750;
    this.mapHeight = Math.max(230, Math.min(380, windowWidth * 530 / 750));
    this.setData({ today:macauTime(Date.now()).today });
    this.suggestTime();
    this.loadPlaces();
    this.filterPlaces();
  },

  onShow() { this.refreshFromStorage(); },
  loadPlaces() {
    this.places = storage.getPlaces().map(p => ({
      ...p, latitude:p.lat, longitude:p.lng, category:p.category || (p.type === '自修室' ? 'room' : 'library')
    }));
  },
  refreshFromStorage() {
    this.loadPlaces();
    const { area, category } = this.data;
    this.points = this.places.filter(p => (!area || p.area === area) && (category === 'all' || p.category === category));
    const now = macauTime(Date.now());
    this.setData({ today:now.today });
    if (this.data.date < now.today || (this.data.date === now.today && this.data.time < clock(now.minute))) this.suggestTime();
    this.refresh();
  },
  suggestTime() {
    const now = macauTime(Date.now());
    const next = Math.ceil((now.minute + 15) / 5) * 5;
    this.setData({ date:now.dates[next >= 1440 ? 1 : 0], time:clock(next % 1440) });
  },

  filterPlaces() {
    const { area, category } = this.data;
    this.points = this.places.filter(p => (!area || p.area === area) && (category === 'all' || p.category === category));
    this.selectedId = null;
    this.fit(this.points.length ? this.points : this.places.filter(p => !area || p.area === area));
  },

  fit(points, minScale = 10) {
    if (points.length) this.setData(frame(points, this.mapWidth, this.mapHeight, minScale));
  },

  refresh() {
    const { date } = this.data;
    const rows = this.points.map(place => {
      const meters = this.origin ? distance(this.origin,place) : 0;
      const hours = describeHours(opening(place.hours,date));
      return { ...place, meters, distanceText:this.origin ? describeDistance(meters) : '',
        dateHours:hours === '今日休馆' ? '当天休馆' : hours };
    }).sort((a,b) => a.meters - b.meters);
    const chosen = rows.find(p => p.id === this.selectedId) || rows[0] || null;
    const related = chosen ? storage.getSchedules().filter(s => s.placeId === chosen.id)
      .sort((a,b) => (a.date+a.time).localeCompare(b.date+b.time)) : [];
    this.setData({ rows, chosen, related, hasOrigin:!!this.origin });
    this.drawPins();
  },

  drawPins() {
    const { chosen, scale } = this.data;
    const chart = local.viewport(this.mapWidth,this.mapHeight,this.data);
    const result = pins(this.points, this.data.online ? Math.floor(scale) : chart.scale, chosen && chosen.id, this.origin);
    this.clusters = result.clusters;
    this.setData({ markers:result.markers,chart,localPins:local.project(chart,result.markers) });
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
    this.origin = null;
    this.setData({ area: 0, category: 'all' });
    this.filterPlaces();
    this.refresh();
  },

  zoom(e) {
    const step = Number(e.currentTarget.dataset.step);
    if (!this.data.online) {
      const chart = this.data.chart;
      this.setData({ ...local.pan(chart,0,0), scale:Math.min(16,Math.max(11,Math.round(chart.scale)+step)) });
    } else this.setData({ scale:Math.min(19,Math.max(10,Math.round(this.data.scale)+step)) });
    this.drawPins();
  },

  onRegionChange(e) {
    if (!this.data.online) return;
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
      this.fit(group, Math.max(13, Math.min(this.data.online ? 19 : 16, Math.floor(this.data.scale) + 1)));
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

  toggleMap() {
    const online = !this.data.online;
    const chart = this.data.chart;
    this.setData({ online, ...(online ? { ...local.pan(chart,0,0),scale:Math.round(chart.scale) } : {scale:chart.scale}) });
    this.drawPins();
  },
  onMapError() {
    if (!this.data.online) return;
    this.toggleMap();
    ui.toast('已切回离线地图');
  },
  localMarker(e) {
    if (this.moved) return;
    this.onMarker({detail:{markerId:e.currentTarget.dataset.id}});
  },
  beginMap(e) {
    const [a,b] = e.touches;
    this.moved = false;
    this.drag = { chart:this.data.chart, x:a.clientX,y:a.clientY,
      span:b ? Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY) : 0 };
  },
  moveMap(e) {
    const d = this.drag;
    if (!d) return;
    const [a,b] = e.touches;
    const dx=a.clientX-d.x, dy=a.clientY-d.y;
    if (Math.hypot(dx,dy)<4 && !b && !this.moved) return;
    this.moved = true;
    if (b && d.span) {
      const span=Math.max(1,Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY));
      this.setData({ ...local.pan(d.chart,0,0),scale:Math.max(11,Math.min(16,d.chart.scale+Math.log2(span/d.span))) });
      this.drawPins();
    } else if (!d.span) {
      const center=local.pan(d.chart,dx,dy);
      const chart=local.viewport(this.mapWidth,this.mapHeight,{...center,scale:d.chart.scale});
      this.setData({ ...local.pan(chart,0,0), chart,localPins:local.project(chart,this.data.markers) });
    }
  },
  endMap() { this.drag = null; },
  tapLocal(e) {
    if (this.moved) return;
    const chart = this.data.chart;
    this.createSelectorQuery().select('.offline').boundingClientRect().selectViewport().scrollOffset().exec(([rect,scroll])=>{
      if (!rect || !scroll) return;
      const x=e.detail.x-rect.left-scroll.scrollLeft, y=e.detail.y-rect.top-scroll.scrollTop;
      if (x<chart.left || x>chart.left+chart.w) return;
      this.onTapMap({detail:local.coordinate(chart,x,y)});
    });
  },
  onResize(e) {
    const width=e.size.windowWidth;
    this.mapWidth=width*702/750;
    this.mapHeight=Math.max(230,Math.min(380,width*530/750));
    this.drawPins();
  },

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

  change(e) {
    this.setData({ [e.currentTarget.dataset.field]:e.detail.value });
    this.refresh();
  },

  details(e) { ui.edit('schedules',{ id:e.currentTarget.dataset.id }); },

  next() {
    const { date, time, chosen } = this.data;
    if (!chosen || !date || !time) return;
    const now = macauTime(Date.now());
    if (date < now.today || (date === now.today && time < clock(now.minute))) return ui.toast('请选择未来的时间');
    const open = opening(chosen.hours,date);
    const [h,m] = time.split(':').map(Number);
    const minutes = h*60+m;
    const proceed = () => ui.edit('schedules', { date,time,placeId:chosen.id,title:'自修' });
    const outside = open && (!open.length || minutes < open[0] || minutes >= open[1]);
    if (outside && !(chosen.hours === 'overnight' && minutes < 120)) {
      wx.showModal({ title:'不在常规开放时段',content:'可在下一步调整时间。',confirmText:'继续',success:r => { if(r.confirm) proceed(); } });
    } else proceed();
  },

  showSource() {
    wx.showModal({
      title: '地点与开放时间',
      content: '来源为澳门公共图书馆、教青局、FreeWiFi.MO、咖啡店官网及到访者分享。按澳门时间和常规时段推算，已录入 2026–2027 年图书馆假期。位置仅供参考。\n\n地点坐标含 © OpenStreetMap contributors (ODbL)\nwww.openstreetmap.org/copyright',
      showCancel: false, confirmText: '知道了'
    });
  }
});
