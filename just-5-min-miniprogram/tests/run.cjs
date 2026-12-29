// node tests/run.cjs [path/to/compiled-wxml.js] — no network, no device data.
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const vm = require('node:vm');
const root = path.resolve(__dirname,'..');
const read = name => fs.readFileSync(path.join(root,name),'utf8');
const config = JSON.parse(read('app.json'));
const ctx = vm.createContext({window:{}, console});
if (process.argv[2]) vm.runInContext(fs.readFileSync(process.argv[2],'utf8'),ctx);
let def, app, last, requests = 0, confirm = true;
const db = {};
const ds = dataset => ({currentTarget:{dataset}});
const field = (key,value) => ({...ds({key}),detail:{value}});
const pause = ms => new Promise(resolve => setTimeout(resolve,ms));
global.App = value => app = value;
global.getApp = () => app;
global.Page = page => def = page;
global.getCurrentPages = () => [];
global.wx = {
  getStorageSync:key => structuredClone(db[key] ?? ''),
  setStorageSync:(key,v) => { db[key] = structuredClone(v); },
  removeStorageSync:key => delete db[key],
  nextTick:fn=>fn(), pageScrollTo(){}, showToast(){}, vibrateShort(){}, setNavigationBarTitle(){},
  getWindowInfo:()=>({windowWidth:375,windowHeight:700}),
  getMenuButtonBoundingClientRect:()=>({bottom:84,right:360}),
  navigateTo:o=>{last=o.url;}, switchTab:o=>{last=o.url;if(o.success)o.success();},
  showModal:o=>o.success && o.success({confirm}),
  request:o=>{requests++;o.fail({});}
};
function page(name, params={}) {
  const route = 'pages/'+name+'/'+name;
  const file = path.resolve(root,route+'.js');
  delete require.cache[file];
  require(file);
  const p = {...def, data:structuredClone(def.data),setData(patch,cb){Object.assign(this.data,patch);if(cb)cb();},
    createSelectorQuery(){return {select(){return this;},boundingClientRect(){return this;},selectViewport(){return this;},scrollOffset(){return this;},exec(){}};},
    render(){
      if (!process.argv[2]) return '';
      const data = vm.runInContext('('+JSON.stringify(this.data)+')',ctx);
      return JSON.stringify(ctx.$gwx('./'+route+'.wxml')(data));
    }};
  const xml = read(route+'.wxml').replace(/<include src="\.\.\/\.\.\/(.+?)"\s*\/>/g,(_,f)=>read(f));
  for(const m of xml.matchAll(/(?:bind|catch):?[a-z]+="(\w+)"/g)) assert.equal(typeof p[m[1]],'function',name+' '+m[1]);
  if (p.onLoad) p.onLoad(params);
  if (p.onShow) p.onShow();
  if (p.onReady) p.onReady();
  p.render();
  return p;
}
async function run() {
  assert.equal(config.pages[0],'pages/launch/launch');
  assert.deepEqual(config.tabBar.list.map(i=>i.text),['日程','清单','自修室','我']);
  for (const tab of config.tabBar.list) {
    assert.ok(config.pages.includes(tab.pagePath));
    for (const icon of [tab.iconPath,tab.selectedIconPath]) {
      const img = fs.readFileSync(path.join(root,icon));
      assert.equal(img.readUInt32BE(16),81);assert.equal(img.readUInt32BE(20),81);
    }
  }
  const storage = require('../utils/storage');
  const breakdown = require('../utils/breakdown');
  const firebase = require('../utils/firebase');
  const today = storage.getTodayStr();
  db.just5_tasks = [{ id:'old', title:'旧事项', category:'背诵', steps:['翻开书'], status:'todo' }];
  db.just5_schedules = [
    {id:'one',title:'旧日程',date:today,tagKey:'exam'},
    {id:'two',title:'自修 @ 旧馆',date:today,tagKey:'review',study:{start:780,end:805,topic:'学习',placeId:13}},
    {id:'three',title:'背词',date:today,tagKey:'custom',tagLabel:'背诵'}];
  require('../app');app.onLaunch();
  const oldId=storage.getTasks()[0].tagIds[0];
  assert.equal(storage.getScheduleById('three').tagIds[0],oldId);
  assert.equal(storage.getScheduleById('two').time,'13:00');
  assert.equal(storage.getScheduleById('two').placeName,'氹仔图书馆');
  const snapshot=structuredClone(db);
  storage.initStorage();assert.deepEqual(db,snapshot);
  const tags=page('tag-manage');
  tags.open(ds({id:oldId}));tags.typeName({detail:{value:'阅读'}});tags.pick(ds({color:'#AABBCC'}));tags.save();
  assert.equal(storage.getTags().find(t=>t.id===oldId).name,'阅读');
  tags.open(ds({id:oldId}));tags.remove();await pause(255);
  assert.deepEqual(storage.getTaskById('old').tagIds,[]);
  assert.deepEqual(storage.getScheduleById('three').tagIds,[]);
  storage.initStorage();assert.ok(!storage.getTags().find(t=>t.id===oldId));
  const contacts=page('contacts');contacts.open(ds({}));contacts.typeName({detail:{value:'朋友'}});contacts.save();
  const cid=storage.getContacts()[0].id;
  const originalContacts=storage.getContacts();
  storage.saveCollection('contacts',originalContacts.concat(
    {id:'second',name:'测试二',avatarColor:'#777777',openid:''},
    {id:'third',name:'测试三',avatarColor:'#999999',openid:''}));
  const sorter=page('contacts');
  const touch=clientY=>({touches:[{clientY}]});
  const rects=[0,1,2].map(i=>({top:100+i*60,bottom:160+i*60,height:60}));
  let measure;
  sorter.createSelectorQuery=()=>({
    selectAll(){return this;},boundingClientRect(){return this;},selectViewport(){return this;},
    scrollOffset(){return this;},exec(fn){measure=()=>fn([rects,{scrollTop:0}]);}
  });
  if(process.argv[2]){
    assert.ok(sorter.render().includes('drag-handle'));
    assert.ok(!sorter.render().includes('上移'));
    assert.ok(tags.render().includes('上移'));
  }
  const order=()=>storage.getContacts().map(c=>c.id);
  sorter.beginSort({...ds({index:0}),...touch(130)});measure();
  sorter.moveSort(touch(300));
  assert.equal(sorter.data.dragTo,2);
  assert.deepEqual(order(),[cid,'second','third']);
  sorter.finishSort();
  assert.deepEqual(page('contacts').data.rows.map(r=>r.id),['second','third',cid]);
  sorter.beginSort({...ds({index:2}),...touch(250)});measure();
  sorter.moveSort(touch(10));sorter.cancelSort();
  assert.deepEqual(order(),['second','third',cid]);
  sorter.beginSort({...ds({index:2}),...touch(250)});
  sorter.moveSort(touch(100));sorter.finishSort();measure();
  assert.deepEqual(order(),[cid,'second','third']);
  sorter.beginSort({...ds({index:0}),...touch(130)});measure();
  sorter.moveSort(touch(145));sorter.onPageScroll({scrollTop:55});
  assert.equal(sorter.data.dragTo,1);
  sorter.onHide();assert.equal(sorter.data.dragFrom,-1);
  storage.saveCollection('contacts',originalContacts);contacts.refreshFromStorage();
  const originalSuggest=breakdown.breakDownWithAI;
  let suggestions=0;
  breakdown.breakDownWithAI=(...args)=>{suggestions++;return originalSuggest(...args);};
  const launch=page('launch');
  launch.input({detail:{value:'  '}});assert.equal(launch.data.ready,false);
  const title='写报告 & 阅读 50%';
  launch.input({detail:{value:title}});
  const routeBeforeResume=last;
  launch.onShow();
  assert.equal(last,routeBeforeResume);
  assert.equal(launch.data.title,title);
  launch.next();
  assert.ok(last.endsWith(encodeURIComponent(title)));
  const edit=page('task-edit',{title:encodeURIComponent(title)});
  assert.equal(edit.data.title,title);assert.equal(edit.data.stepsEnabled,false);
  assert.equal(edit.data.focus,false);
  assert.equal(page('task-edit').data.focus,true);
  edit.fold(ds({key:'tagsOpen'}));assert.equal(edit.data.tagsOpen,true);
  edit.fold(ds({key:'contactsOpen'}));assert.ok(edit.data.contactsOpen && !edit.data.tagsOpen);
  edit.tag(ds({id:'review'}));edit.tag(ds({id:'exam'}));edit.person(ds({id:cid}));
  edit.stepMode(ds({value:'1'}));edit.stepCount(ds({value:5}));
  edit.stepText({ ...ds({index:0}),detail:{value:'先写一句'} });
  edit.changeStep(ds({index:0,direction:'1'}));
  assert.equal(edit.data.steps[1].text,'先写一句');
  edit.changeStep(ds({index:0,direction:'remove'}));assert.equal(edit.data.steps.length,4);
  assert.equal(requests,0);
  assert.equal(suggestions,0);
  const beforePartialSave=storage.getTasks().length;
  edit.save(ds({mode:'start'}));assert.equal(storage.getTasks().length,beforePartialSave);
  assert.equal(edit.data.missingStep,1);
  await edit.suggest();await pause(5);assert.equal(edit.data.steps.length,4);
  assert.ok(edit.data.source.includes('本地'));
  assert.equal(edit.data.steps[0].text,'先写一句');
  assert.equal(suggestions,1);
  for(let n=1;n<=5;n++)assert.equal((await originalSuggest('温习功课',n)).steps.length,n);
  breakdown.breakDownWithAI=originalSuggest;
  edit.pickLink({detail:{value:'1'}});edit.render();edit.save(ds({mode:'save'}));
  assert.equal(last,'/pages/tasks/tasks');
  const task=storage.getTasks()[0];
  assert.equal(storage.getScheduleById('one').linkedTaskId,task.id);
  assert.equal(task.tagIds.length,2);assert.equal(task.contactIds[0],cid);
  assert.ok(!edit.onShareAppMessage().path.includes(cid));
  launch.onHide();launch.onShow();assert.ok(launch.data.hidden);
  await pause(310);assert.equal(last,'/pages/schedule/schedule');
  const tasks=page('tasks');
  assert.equal(tasks.changeView,undefined);assert.equal(tasks.data.grid.length,0);
  assert.equal(tasks.data.groups.filter(g=>g.rows.some(r=>r.id===task.id)).length,2);
  if(process.argv[2])assert.ok(tasks.render().includes(title));
  assert.equal(tasks.data.related.length,0);
  tasks.openEntry(ds({id:task.id}));assert.ok(last.includes('task-edit'));
  tasks.filter(ds({id:'done'}));assert.ok(!tasks.data.groups.some(g=>g.rows.some(r=>r.id===task.id)));
  tasks.filter(ds({id:''}));
  tasks.selectFilter(ds({key:task.tagIds[0]}));
  assert.equal(tasks.data.groups.length,1);
  assert.equal(tasks.data.groups[0].id,task.tagIds[0]);
  tasks.filter(ds({id:'done'}));assert.ok(!tasks.data.groups.length);
  tasks.filter(ds({id:''}));tasks.selectFilter(ds({key:''}));
  tasks.check(ds({id:task.id}));await pause(245);
  assert.equal(storage.getTaskById(task.id).status,'done');
  assert.ok(!storage.getScheduleById('one').done);
  storage.toggleEntry('tasks',task.id);
  const schedule=page('schedule');
  assert.deepEqual(schedule.data.filterItems,tasks.data.filterItems);
  const dayCell=schedule.data.grid.find(cell=>cell.day===today);
  assert.equal(dayCell.marks.length,3);
  assert.equal(dayCell.extra,schedule.data.current.length-3);
  assert.ok(dayCell.hasTask);
  assert.ok(!JSON.stringify(schedule.data.grid).includes('旧日程'));
  assert.ok(!JSON.stringify(schedule.data.grid).includes(task.title));
  assert.ok(schedule.data.related.length);assert.ok(schedule.data.reminders.length);
  assert.equal(schedule.data.panel,'');
  if(process.argv[2]){
    const month=schedule.render();
    assert.ok(month.includes('event-dot') && month.includes('今明提醒'));
    assert.ok(!month.includes('旧日程') && !month.includes(task.title));
  }
  schedule.revealReminders();
  if(process.argv[2])assert.ok(schedule.render().includes('旧日程'));
  schedule.dismiss(ds({id:'one'}));assert.equal(schedule.data.reminders.length,0);
  assert.equal(schedule.data.panel,'');
  assert.equal(schedule.changeView,undefined);assert.ok([35,42].includes(schedule.data.grid.length));
  const caption=require('../utils/calendar-caption');
  assert.equal(caption('2026-12-28').caption,'二十');
  assert.equal(caption('2026-12-27').caption,'53周');
  assert.equal(caption('2026-12-22').caption,'冬至');
  assert.equal(caption('2026-02-17').caption,'春节');
  assert.equal(caption('2026-02-16').caption,'除夕');
  schedule.pickMonth({detail:{value:'2026-12'}});
  assert.equal(schedule.data.grid.length,35);
  assert.equal(schedule.data.grid[0].day,'2026-11-29');
  schedule.beginSwipe({touches:[{clientX:225,clientY:220}]});
  schedule.endSwipe({changedTouches:[{clientX:72,clientY:210}]});
  assert.equal(schedule.data.month,'2027-01');
  assert.equal(schedule.data.grid.length,42);
  schedule.selectFilter(ds({key:'exam'}));
  assert.equal(schedule.data.panel,'');assert.equal(schedule.data.tag,'exam');
  assert.equal(schedule.data.filterItems[schedule.data.filterIndex].key,'exam');
  schedule.selectFilter(ds({key:''}));schedule.shiftMonth(ds({step:0}));
  assert.equal(schedule.data.date,today);
  schedule.selectDay(ds({date:today}));assert.equal(schedule.data.panel,'day');
  assert.equal(schedule.data.groups.length,0);
  assert.ok(schedule.data.current.some(s=>s.id==='one'));
  assert.ok(schedule.data.related.some(t=>t.id===task.id));
  const markup=read('shared/board.wxml');
  assert.match(markup,/filter-bar\.wxml/);
  assert.match(read('pages/study-room/study-room.wxml'),/filter-bar\.wxml/);
  assert.doesNotMatch(markup,/changeView|segment-item|data-mode=/);
  assert.doesNotMatch(markup.slice(markup.indexOf('class="related arrive"'),markup.indexOf('class="primary add-date"')),/bindtap|catchtap/);
  if(process.argv[2]) {
    assert.ok(tasks.render().includes('filter-chip'));
    assert.ok(schedule.render().includes('filter-chip'));
    assert.ok(!tasks.render().includes('calendar arrive'));
    assert.ok(schedule.render().includes('相关事项'));
    assert.ok(schedule.render().includes('旧日程'));
  }
  schedule.openEntry(ds({id:'one'}));assert.ok(last.includes('schedule-edit'));
  const details=page('schedule-edit',{id:'one'});
  assert.equal(details.data.focus,false);assert.equal(details.data.tagCount,1);
  details.field(field('title','数学测验'));details.person(ds({id:cid}));details.save(ds({mode:'save'}));
  const shared=page('schedule-edit',{shared:'1',id:'one',title:'分享的草稿',date:'2026-02-31',time:'88:00',placeId:'1'});
  assert.equal(shared.itemId,'');
  assert.equal(shared.data.date,today);assert.equal(shared.data.time,'');
  assert.equal(shared.data.placeId,'');assert.deepEqual(shared.contactIds,[]);
  contacts.open(ds({id:cid}));contacts.remove();await pause(240);
  assert.equal(storage.getTaskById(task.id).contactIds.length,0);
  assert.equal(storage.getScheduleById('one').contactIds.length,0);
  schedule.practice(ds({id:'one'}));assert.equal(app.globalData.taskId,task.id);
  assert.equal(last,'/pages/timer/timer');
  let timer=page('timer');
  try {
    timer.since-=64000;timer.tick();timer.onPauseTimer();timer.onUnload();
    timer=page('timer');assert.ok(timer.data.elapsedSeconds>=64);assert.equal(storage.getStats().todayStartCount,1);
    timer.onOpenWrapUp();timer.onStepTap(ds({index:0}));timer.onSelectBlocker(ds({key:'too_hard'}));
    timer.onToggleMarkDone(ds({done:'1'}));timer.render();timer.onConfirmWrapUp();
    assert.equal(storage.getStats().todayFocusMinutes,1);assert.equal(storage.getTaskById(task.id).status,'done');
    assert.equal(last,'/pages/me/me');
  } finally { timer.onUnload(); }
  const countBefore=storage.getTasks().length;
  const completedAt=storage.getTaskById(task.id).completedAt;
  schedule.practice(ds({id:'one'}));
  assert.equal(app.globalData.taskId,task.id);
  assert.equal(storage.getTasks().length,countBefore);
  const practice=page('timer');
  try {
    assert.equal(storage.getTaskById(task.id).status,'done');
    assert.equal(storage.getTaskById(task.id).completedAt,completedAt);
  } finally { practice.onUnload(); }
  storage.writeEntry('tasks',{id:task.id},true);
  assert.equal(storage.getScheduleById('one').linkedTaskId,'');
  const room=page('study-room');
  if(process.argv[2])assert.ok(room.render().includes('filter-chip'));
  assert.equal(room.data.rows.length,19);assert.ok(room.data.markers.length);
  const local=require('../pages/study-room/local-map');
  assert.equal(room.data.online,false);
  assert.equal(room.data.filterItems[room.data.filterIndex].key,'all');
  assert.equal(room.data.localPins.length,3);
  assert.equal(room.data.chart.tiles.length,0);
  for(let x=0;x<7;x++)for(let y=0;y<10;y++){
    const tile=fs.readFileSync(path.join(root,'assets/study/detail/'+x+'-'+y+'.png'));
    assert.equal(tile.readUInt32BE(16),1400);assert.equal(tile.readUInt32BE(20),1360);
  }
  const atlas=fs.readFileSync(path.join(root,'assets/study/macau.png'));
  assert.equal(atlas.readUInt32BE(16),2450);
  assert.equal(atlas.readUInt32BE(20),3400);
  for(const p of storage.getPlaces()){
    const frame=local.viewport(350,265,{latitude:p.lat,longitude:p.lng,scale:16});
    assert.ok(frame.tiles.length>=1 && frame.tiles.length<=4);
    assert.ok(frame.tiles.every(tile=>tile.x<frame.width && tile.y<frame.height && tile.x+tile.w>=0 && tile.y+tile.h>=0));
    const [dot]=local.project(frame,[{latitude:p.lat,longitude:p.lng,id:p.id}]);
    const location=local.coordinate(frame,dot.x,dot.y);
    assert.ok(Math.abs(location.latitude-p.lat)<1e-7 && Math.abs(location.longitude-p.lng)<1e-7);
  }
  room.toggleMap();assert.equal(room.data.online,true);
  room.onMapError();assert.equal(room.data.online,false);
  room.zoom(ds({step:1}));assert.equal(room.data.chart.scale,12);
  room.resetMap();
  room.onMarker({detail:{markerId:room.data.markers[0].id}});assert.ok(room.data.scale>=13);
  const visible=room.data.localPins.flatMap(pin=>room.clusters[pin.id] || [pin]).map(p=>p.id);
  assert.deepEqual(visible.sort(),storage.getPlaces().filter(p=>p.area===1).map(p=>p.id).sort());
  room.beginMap({touches:[{clientX:100,clientY:100}]});
  const start=room.data.chart.left;
  room.moveMap({touches:[{clientX:115,clientY:100}]});
  assert.ok(Math.abs(room.data.chart.left-start-15)<0.01);
  room.endMap();
  room.beginMap({touches:[{clientX:100,clientY:100},{clientX:150,clientY:100}]});
  room.moveMap({touches:[{clientX:100,clientY:100},{clientX:200,clientY:100}]});
  assert.equal(room.data.chart.scale,14);
  room.endMap();
  room.selectFilter(ds({key:'room'}));assert.equal(room.data.filterItems[room.data.filterIndex].key,'room');assert.equal(room.data.rows.length,2);
  room.resetMap();room.onMarker({detail:{markerId:13}});
  assert.equal(room.data.related.length,1);
  room.change({currentTarget:{dataset:{field:'date'}},detail:{value:storage.addDaysYMD(new Date(),1)}});
  room.setData({time:'16:30'});room.next();assert.ok(last.includes('placeId=13'));
  const se=page('schedule-edit',{date:room.data.date,time:'16%3A30',title:encodeURIComponent('自修'),placeId:'13'});
  assert.ok(se.tagIds.includes('study'));assert.equal(se.data.placeName,'氹仔图书馆');assert.equal(se.data.time,'16:30');
  se.save(ds({mode:'save'}));room.onShow();assert.equal(room.data.related.length,2);
  assert.ok(config.requiredPrivateInfos.includes('getLocation'));
  assert.ok(config.permission['scope.userLocation'].desc);
  let locationRequest, calls=0;
  wx.getLocation=opts=>{locationRequest=opts;calls++;};
  const nearby=page('study-room');
  assert.equal(locationRequest.type,'gcj02');
  const pos={latitude:22.196,longitude:113.551};
  locationRequest.success(pos);
  nearby.onShow();
  assert.equal(calls,1);
  assert.equal(nearby.data.locationState,'gps');
  assert.deepEqual(nearby.data.nearest.map(p=>p.category),['library','room']);
  assert.ok(nearby.data.nearest.every(p=>p.distanceText && p.name));
  assert.equal(nearby.data.nearest[0].distanceText,'110 米');
  assert.ok(nearby.data.rows.every((r,i,a)=>!i || r.meters>=a[i-1].meters));
  assert.equal(nearby.data.chosen,nearby.data.rows[0]);
  assert.ok(nearby.data.shopLabels.length>0);
  nearby.showMerchant(ds({id:nearby.data.shopLabels[0].id}));
  assert.deepEqual(nearby.origin,pos);
  for (const first of nearby.data.nearest) {
    assert.ok(first.kind);
    nearby.selectFilter(ds({key:first.category}));
    assert.equal(nearby.data.chosen.id,first.id);
  }
  nearby.selectFilter(ds({key:'all'}));
  nearby.retryLocation();
  locationRequest.success({latitude:22.195572,longitude:113.546889});
  assert.equal(nearby.data.rows[0].category,'cafe');
  assert.equal(nearby.data.chosen.id,nearby.data.nearest[0].id);
  assert.notEqual(nearby.data.chosen.category,'cafe');
  nearby.selectPlace(18);
  assert.equal(nearby.data.chosen.category,'cafe');
  assert.equal(nearby.data.chosen.distanceText,'不足 50 米');
  nearby.beginMap({touches:[{clientX:0,clientY:0},{clientX:30,clientY:0}]});
  nearby.moveMap({touches:[{clientX:0,clientY:0},{clientX:200,clientY:0}]});
  nearby.endMap();
  assert.equal(nearby.data.chart.scale,18);
  nearby.zoom(ds({step:1}));
  assert.equal(nearby.data.chart.scale,18);
  assert.ok(nearby.data.chart.tiles.length);
  nearby.toggleMap();
  for(let i=0;i<3;i++)nearby.zoom(ds({step:1}));
  assert.equal(nearby.data.scale,20);
  nearby.toggleMap();
  assert.equal(nearby.data.scale,18);
  nearby.resetMap();
  assert.equal(nearby.data.shopLabels.length,0);
  nearby.retryLocation();
  nearby.onTapMap({detail:pos});
  locationRequest.success({latitude:40,longitude:116});
  assert.deepEqual(nearby.origin,pos);
  nearby.retryLocation();
  locationRequest.success({latitude:40,longitude:116});
  assert.ok(nearby.data.offMap && !nearby.data.markers.some(p=>p.id===99));
  nearby.resetMap();
  wx.getSetting=o=>o.success({authSetting:{'scope.userLocation':false}});
  nearby.retryLocation();locationRequest.fail();
  assert.equal(nearby.data.locationState,'denied');
  assert.equal(nearby.data.nearest.length,0);
  assert.equal(nearby.data.chosen.distanceText,'');
  wx.openSetting=o=>o.success({authSetting:{'scope.userLocation':true}});
  nearby.retryLocation();
  assert.equal(nearby.data.locationState,'loading');
  nearby.onHide();locationRequest.success(pos);
  assert.ok(!nearby.data.hasOrigin);
  delete wx.getLocation;delete wx.getSetting;delete wx.openSetting;

  const nav=page('study-room');
  const {destination}=require('../pages/study-room/destination');
  for (const place of nav.places) {
    const target=destination(place);
    assert.ok(fs.existsSync(path.join(root,target.qr)));
    assert.ok(target.link.startsWith('https://www.google.com/maps/dir/?api=1&destination='));
  }
  let openOptions, navCalls=0, copied;
  wx.openLocation=o=>{openOptions=o;navCalls++;};
  wx.setClipboardData=o=>{copied=o.data;o.success();};
  wx.getDeviceInfo=()=>({platform:'devtools'});
  nav.selectPlace(1);nav.openMap();
  assert.equal(navCalls,0);
  assert.equal(nav.data.navigation.name,nav.data.chosen.name);
  assert.ok(nav.data.navigation.link.endsWith('22.198451%2C113.546842'));
  if(process.argv[2])assert.ok(nav.render().includes('复制路线链接'));
  nav.copyDestination(ds({copy:'route'}));assert.equal(copied,nav.data.navigation.link);
  nav.copyDestination(ds({copy:'address'}));assert.ok(copied.includes(nav.data.chosen.address));
  nav.openWechatMap();nav.openWechatMap();
  assert.equal(navCalls,1);
  assert.equal(openOptions.latitude,nav.data.chosen.latitude);
  openOptions.fail({errMsg:'openLocation:fail'});
  assert.equal(nav.data.navState,'failed');
  nav.closeNavigation();
  wx.getDeviceInfo=()=>({platform:'ios'});
  nav.selectPlace(16);nav.openMap();
  assert.equal(navCalls,2);assert.equal(openOptions.name,nav.data.chosen.name);
  openOptions.success();
  assert.equal(nav.data.navState,'ready');
  nav.closeNavigation();
  const originalTimeout=global.setTimeout;
  let expired;
  try {
    global.setTimeout=(fn,ms)=>{assert.equal(ms,5000);expired=fn;};
    nav.openMap();
  } finally {global.setTimeout=originalTimeout;}
  expired();openOptions.success();
  assert.equal(nav.data.navState,'failed');
  nav.openWechatMap();nav.onHide();openOptions.fail({});
  assert.equal(nav.data.navState,'ready');
  nav.closeNavigation();
  delete wx.openLocation;nav.openMap();
  assert.equal(nav.data.navState,'failed');
  nav.closeNavigation();delete wx.getDeviceInfo;delete wx.setClipboardData;
  assert.equal(requests,0);
  const me=page('me');me.reset(ds({mode:'demo'}));me.expand();me.render();
  me.analyze();assert.equal(last,'/pages/analysis/analysis');
  assert.ok(me.data.board.peak);
  assert.ok(me.data.board.venues.length);assert.ok(me.data.board.people.length);
  const chat=page('analysis');
  await pause(1);
  assert.equal(chat.data.online,false);
  await chat.suggest(ds({index:0}));
  assert.equal(chat.data.turns[0].source,'local');
  assert.ok(chat.data.turns[0].answer.includes('完成率'));
  assert.equal(requests,0);
  chat.onUnload();
  const chatCalls=[];
  let delayed;
  wx.cloud={
    init(){},
    callFunction:async o=>{
      chatCalls.push(o.data);
      if(o.data.action==='status')return {result:{ready:true}};
      if(delayed)return new Promise(resolve=>{delayed=resolve;});
      return {result:{answer:'模拟答复'}};
    }
  };
  const online=page('analysis');
  await pause(1);
  assert.equal(online.data.turns.length,1);
  assert.deepEqual(chatCalls[0],{action:'status'});
  online.input({detail:{value:'  你好  '}});
  confirm=false;await online.submit();confirm=true;
  assert.equal(chatCalls.length,1);
  await online.submit();
  assert.equal(chatCalls[1].messages.length,1);
  assert.equal(chatCalls[1].messages[0].content,'你好');
  assert.equal(chatCalls[1].summary.completion,me.data.board.completion);
  for(const key of ['tags','venues','people','tasks','contacts','title','logs'])assert.ok(!(key in chatCalls[1].summary));
  assert.equal(online.data.turns[1].source,'online');
  await online.send('然后呢？');
  assert.deepEqual(chatCalls[2].messages.map(m=>m.role),['user','assistant','user']);
  assert.equal(chatCalls[2].messages[1].content,'模拟答复');
  online.toggleStats();await online.send('再短一点');
  assert.ok(!('summary' in chatCalls[3]));
  assert.equal(chatCalls[3].messages.length,1);
  delayed=true;
  const waitForReply=online.send('预备取消');
  await online.send('重复发送');
  assert.equal(chatCalls.length,5);
  online.stop();delayed({result:{answer:'过期的答复'}});await waitForReply;
  assert.ok(!JSON.stringify(online.data.turns).includes('过期的答复'));
  wx.cloud.callFunction=async()=>{throw new Error('offline');};
  await online.submit();assert.ok(online.data.turns.at(-1).failed);
  const num=online.data.turns.length;
  wx.cloud.callFunction=async()=>({result:{answer:'恢复'}});
  await online.retry();assert.equal(online.data.turns.length,num);
  assert.equal(online.data.turns.at(-1).answer,'恢复');
  let sent=0;
  wx.cloud.callFunction=async o=>{sent=o.data.messages.length;return {result:{answer:'继续'}};};
  for(let i=0;i<8;i++)await online.send('继续');
  assert.equal(sent,11);
  const timeoutFn=global.setTimeout;
  try {
    global.setTimeout=fn=>timeoutFn(fn,0);
    wx.cloud.callFunction=()=>new Promise(()=>{});
    await online.send('测试超时');
    assert.equal(online.data.turns.at(-1).failed,true);
    assert.equal(online.data.pending,false);
  } finally {global.setTimeout=timeoutFn;}
  online.render();online.resetChat();assert.equal(online.data.turns.length,0);
  online.onUnload();delete wx.cloud;
  await require('./studyChat.cjs')();
  me.remind({detail:{value:false}});schedule.onShow();assert.equal(schedule.data.reminders.length,0);
  const cache={};
  firebase.isEnabled=()=>true;
  firebase.pullAll=async()=>structuredClone(cache);
  firebase.pushNode=async(key,value)=>{cache[key]=structuredClone(value);return {synced:true};};
  assert.ok(await storage.syncFromFirebase());
  for(const k of ['tasks','schedules','contacts','settings','tags','places','profile','stats'])assert.ok(cache[k]);
  const snapshotBeforeWrite=structuredClone(cache);
  storage.updateSettings({nickname:'本机更新'});
  firebase.pullAll=async()=>{await pause(10);return snapshotBeforeWrite;};
  assert.ok(await storage.syncFromFirebase());
  assert.equal(storage.getSettings().nickname,'本机更新');
  firebase.pullAll=async()=>structuredClone(cache);
  storage.saveCollection('tags',[]);assert.ok(await storage.syncFromFirebase());
  assert.equal(storage.getTags().length,0);
  me.reset(ds({mode:'clear'}));assert.equal(storage.getContacts().length,0);
  assert.equal(storage.getTasks().length,0);assert.equal(storage.getPlaces().length,19);
  console.log('PASS v2 migration / CRUD / sharing / schedule and tasks / alerts / timer / map / dashboard / GLM chat / sync mocks');
}
run().catch(e=>{console.error(e.stack);process.exitCode=1;});
