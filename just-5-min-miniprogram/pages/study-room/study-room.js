const storage = require('../../utils/storage');
const ui = require('../../utils/ui');
const { areas, categories } = require('../../utils/studyPlaces');
const { macauTime, opening, describeHours, distance, describeDistance, clock } = require('../../utils/studyPlanner');
const { frame, pins } = require('./map');
const local = require('./local-map');
const shops = require('./merchant-layer');
const { destination } = require('./destination');


Page({
  data: {
    areas, filterItems:categories, filterIndex:0, area: 0, category: 'all', date:'', time:'', today:'',
    related:[],
    latitude: 22.17, longitude: 113.556, scale: 11,
    markers: [], rows: [], chosen: null, hasOrigin: false,
    online:false, localPins:[], chart:null, shopLabels:[], maxScale:local.maxScale,
    locationState:'idle', nearest:[], offMap:false,
    navigation:null, navState:'', desktop:false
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

  onShow() {
    this.refreshFromStorage();
    const state = this.data.locationState;
    if ((state === 'idle' || (state === 'gps' && Date.now()-this.locatedAt > 300000)) && !this.selectedId) {
      this.locate();
    }
  },
  onHide() {
    this.stopLocating();
    this.stopNavigationWait();
    if (this.data.navState === 'opening') this.setData({navState:'ready'});
  },
  onUnload() { this.stopLocating(); this.stopNavigationWait(); },
  stopLocating() {
    this.locationRequest = null;
    if (this.data.locationState === 'loading') this.setData({locationState:this.previousState});
  },
  retryLocation() {
    if (!this.locationDenied || !wx.openSetting) return this.locate();
    wx.openSetting({
      success:res => {
        if (res.authSetting['scope.userLocation']) {
          this.locationDenied = false;
          this.locate();
        }
      }
    });
  },
  locate() {
    if (!wx.getLocation || this.locationRequest) return;
    const request = {};
    this.locationRequest = request;
    this.previousState = this.data.locationState;
    this.setData({locationState:'loading'});
    const failed = (denied=false) => {
      if (request !== this.locationRequest) return;
      this.locationRequest = null;
      this.locationDenied = denied;
      this.setData({locationState:denied ? 'denied' : 'failed'});
      ui.toast('定位未成功，可点地图空白处选起点');
    };
    wx.getLocation({
      type:'gcj02',
      success:({latitude,longitude}) => {
        if (request !== this.locationRequest) return;
        if (!Number.isFinite(latitude) || !Number.isFinite(longitude) ||
          Math.abs(latitude)>90 || Math.abs(longitude)>180) return failed();
        this.locationRequest = null;
        this.locatedAt = Date.now();
        this.origin = {latitude,longitude};
        this.setData({locationState:'gps',manualOrigin:false});
        this.selectedId = null;
        this.refresh(true);
      },
      fail:() => {
        if (request !== this.locationRequest) return;
        if (!wx.getSetting) return failed();
        wx.getSetting({
          success:r=>failed(r.authSetting['scope.userLocation'] === false),
          fail:()=>failed()
        });
      }
    });
  },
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

  refresh(focusNearest = false) {
    const { date } = this.data;
    const rows = this.points.map(place => {
      const meters = this.origin ? distance(this.origin,place) : 0;
      const hours = describeHours(opening(place.hours,date));
      return { ...place, meters, distanceText:this.origin ? describeDistance(meters) : '',
        dateHours:hours === '今日休馆' ? '当天休馆' : hours };
    }).sort((a,b) => a.meters - b.meters);
    // 全部地点仍按距离排列，自动推荐只取各类型最近的自修室和图书馆。
    const nearest = this.origin && this.data.category === 'all'
      ? ['room','library'].map(key=>rows.find(p=>p.category===key))
        .filter(Boolean).sort((a,b)=>a.meters-b.meters) : [];
    const chosen = rows.find(p=>p.id===this.selectedId) || nearest[0] || rows[0] || null;
    const related = chosen ? storage.getSchedules().filter(s => s.placeId === chosen.id)
      .sort((a,b) => (a.date+a.time).localeCompare(b.date+b.time)) : [];
    const open = chosen && opening(chosen.hours,date);
    const [hour,minute] = this.data.time.split(':').map(Number);
    const at = hour*60+minute;
    const outside = !!open && (!open.length || at<open[0] || at>=open[1])
      && !(chosen.hours==='overnight' && at<120);
    const offMap = !!this.origin && !local.contains(this.origin);
    if (focusNearest && this.origin && chosen && !offMap) this.fit([this.origin,chosen]);
    this.setData({ rows, chosen, related, outside, nearest, hasOrigin:!!this.origin, offMap });
    this.drawPins();
  },

  drawPins() {
    const { chosen, scale } = this.data;
    const chart = local.viewport(this.mapWidth,this.mapHeight,this.data);
    const result = pins(this.points, this.data.online ? Math.floor(scale) : chart.scale, chosen && chosen.id,
      this.data.offMap ? null : this.origin);
    this.clusters = result.clusters;
    this.setData({ markers:result.markers,...this.layers(chart,result.markers) });
  },
  layers(chart,markers) {
    const localPins = local.project(chart,markers);
    return {chart,localPins,shopLabels:this.data.online ? [] : shops.labels(chart,localPins)};
  },
  showMerchant(e) {
    if (this.moved && !this.data.online) return;
    const shop = this.data.online ? e.detail : this.data.shopLabels.find(p=>p.id===e.currentTarget.dataset.id);
    if (shop && shop.name) wx.showModal({title:shop.kind || '地图地标',content:shop.name,showCancel:false});
  },

  onArea(e) {
    this.setData({ area: Number(e.detail.value) });
    this.filterPlaces();
    this.refresh(true);
  },

  selectFilter(e) {
    const category = e.currentTarget.dataset.key;
    this.setData({ category, filterIndex:categories.findIndex(item=>item.key===category) });
    this.filterPlaces();
    this.refresh(true);
  },

  resetMap() {
    this.stopLocating();
    this.origin = null;
    this.setData({ area: 0, category: 'all', filterIndex:0, locationState:this.locationDenied ? 'denied' : 'cleared', manualOrigin:false });
    this.filterPlaces();
    this.refresh();
  },

  zoom(e) {
    const step = Number(e.currentTarget.dataset.step);
    if (!this.data.online) {
      const chart = this.data.chart;
      this.setData({ ...local.pan(chart,0,0), scale:Math.min(local.maxScale,Math.max(11,Math.round(chart.scale)+step)) });
    } else this.setData({ scale:Math.min(20,Math.max(10,Math.round(this.data.scale)+step)) });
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
      this.fit(group, Math.max(13, Math.min(this.data.online ? 20 : local.maxScale, Math.floor(this.data.scale) + 1)));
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
    this.stopLocating();
    this.selectedId = id;
    this.fit([place], Math.max(16, this.data.scale));
    this.refresh();
  },

  onTapMap(e) {
    const { latitude, longitude } = e.detail;
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return;
    this.stopLocating();
    this.setData({locationState:'manual',manualOrigin:true});
    this.origin = { latitude, longitude };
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
      this.setData({ ...local.pan(d.chart,0,0),scale:Math.max(11,Math.min(local.maxScale,d.chart.scale+Math.log2(span/d.span))) });
      this.drawPins();
    } else if (!d.span) {
      const center=local.pan(d.chart,dx,dy);
      const chart=local.viewport(this.mapWidth,this.mapHeight,{...center,scale:d.chart.scale});
      this.setData({ ...local.pan(chart,0,0), ...this.layers(chart,this.data.markers) });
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
    if (!this.data.chosen || this.data.navigation) return;
    const platform = wx.getDeviceInfo ? wx.getDeviceInfo().platform : '';
    const desktop = ['devtools','windows','mac','linux'].includes(platform);
    this.setData({navigation:destination(this.data.chosen), desktop, navState:'ready'});
    // 模拟器可能返回 openLocation:ok 却只显示空白页。保留独立的路线入口。
    if (!desktop) this.openWechatMap();
  },
  openWechatMap() {
    if (!this.data.navigation || this.navRequest) return;
    const {name,address,latitude,longitude} = this.data.navigation;
    if (!wx.openLocation || !Number.isFinite(latitude) || !Number.isFinite(longitude) ||
        Math.abs(latitude)>90 || Math.abs(longitude)>180) {
      this.setData({navState:'failed'});
      return;
    }
    const request = {};
    this.navRequest = request;
    this.setData({navState:'opening'});
    const finish = navState => {
      if (this.navRequest !== request) return;
      this.stopNavigationWait();
      this.setData({navState});
    };
    this.navTimeout = setTimeout(()=>finish('failed'),5000);
    try {
      wx.openLocation({
        name,address,latitude,longitude,scale:17,
        success:()=>finish('ready'),
        fail:err=>finish(/cancel/i.test(err && err.errMsg) ? 'ready' : 'failed')
      });
    } catch (err) { finish('failed'); }
  },
  stopNavigationWait() {
    clearTimeout(this.navTimeout);
    this.navRequest = null;
  },
  closeNavigation() {
    this.stopNavigationWait();
    this.setData({navigation:null,navState:'',copyText:''});
  },
  copyDestination(e) {
    if (!this.data.navigation) return;
    const {name,address,link} = this.data.navigation;
    const route = e.currentTarget.dataset.copy === 'route';
    const data = route ? link : (name+' '+address).trim();
    wx.setClipboardData({
      data,
      success:()=>ui.toast(route ? '已复制，请粘贴到浏览器' : '已复制地点和地址'),
      fail:()=>{ if (this.data.navigation && this.data.navigation.link === link) this.setData({copyText:data}); }
    });
  },
  keepNavigation() {},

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
    ui.edit('schedules', { date,time,placeId:chosen.id,title:'自修' });
  },

  showSource() {
    wx.showModal({
      title: '地点与开放时间',
      content: '来源为澳门公共图书馆、教青局、FreeWiFi.MO、咖啡店官网及到访者分享。按澳门时间和常规时段推算，已录入 2026–2027 年图书馆假期。位置仅供参考。\n\n地点坐标含 © OpenStreetMap contributors (ODbL)\nwww.openstreetmap.org/copyright',
      showCancel: false, confirmText: '知道了'
    });
  }
});
