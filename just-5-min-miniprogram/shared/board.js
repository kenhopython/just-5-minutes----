const store = require('../utils/storage');
const ui = require('../utils/ui');
const caption = require('../utils/calendar-caption');
const week = ['日','一','二','三','四','五','六'];
const statuses = [
  { id: '', name: '全部' }, { id: 'todo', name: '待开始' },
  { id: 'started', name: '已开始' }, { id: 'done', name: '已完成' }
];
const dateOrder = (a,b) => a.date.localeCompare(b.date) || (a.time || '').localeCompare(b.time || '');
const byState = (a,b) => Number(a.finished) - Number(b.finished);

function mark(row, slot) {
  const color = /^#[0-9a-f]{6}$/i.test(row.color) ? row.color : '#547B68';
  return { slot, color, finished:row.finished };
}

function calendar(date, rows, secondary, today, cellHeight) {
  const [y,m] = date.split('-').map(Number);
  const first = new Date(y,m-1,1);
  const weeks = Math.max(5, Math.ceil((first.getDay()+new Date(y,m,0).getDate())/7));
  const monthly = rows.filter(item=>item.date.slice(0,7)===date.slice(0,7));
  const completed = monthly.filter(item=>item.finished).length;
  const progress = { total:monthly.length, completed,
    percent:monthly.length ? Math.round(100*completed/monthly.length) : 0 };
  const grid = [];
  const current = rows.filter(r => r.date === date);
  const related = secondary.filter(r => r.date === date ||
    current.some(primary => primary.linkedTaskId === r.id));
  for (let i = 0; i < weeks*7; i++) {
    const day = store.addDaysYMD(first,i-first.getDay());
    const items = rows.filter(r => r.date === day);
    const hasTask = secondary.some(r=>r.date===day && !r.finished);
    grid.push({
      day, ...caption(day), num:Number(day.slice(-2)), outside:day.slice(0,7)!==date.slice(0,7),
      today:day===today, selected:day===date, hasTask,
      marks:items.slice(0,3).map(mark), extra:Math.max(0,items.length-3)
    });
  }
  return { grid, cellHeight, weeks, current, related, progress, month:date.slice(0,7),
    year:y, monthLabel:m+'月', dayCaption:caption(date).caption,
    dateLabel:ui.displayDate(date)+(date===today?' · 今天':'') };
}

function taskGroups(rows,tags) {
  return tags.concat({ id:'untagged', name:'未设标签', color:'#91897F' }).map(tag => ({
    ...tag, rows: rows.filter(t => tag.id === 'untagged' ? !t.tagIds.length : t.tagIds.includes(tag.id))
  })).filter(g => g.rows.length);
}

function reminders(events, today) {
  const prefs = store.getSettings();
  if (!prefs.reminders) return [];
  const tomorrow = store.addDaysYMD(new Date(),1);
  return events.filter(e => !e.finished && (e.date === today || e.date === tomorrow)
    && e.labels.some(tag => ['exam','homework'].includes(tag.id) || /测验|作业|考试/.test(tag.name))
    && !prefs.hiddenReminders.includes(e.id + today))
    .map(e => ({ id:e.id, label:(e.date === today ? '今天' : '明天') + ' · ' + e.title }));
}

module.exports = function createBoard(name) {
  const task = name === 'tasks';
  const kind = task ? 'tasks' : 'schedules';
  return {
    data: {
      task, kind, week, statuses,
      status:'', tag:'', date:'', grid:[], groups:[], current:[], related:[], cellHeight:126,
      panel:'', navTop:36, navRight:98,
      filterItems:[], filterIndex:0, reminders:[], hidden:{}, flash:'', checking:'', checkValue:false
    },
    onLoad() { if (!task) this.measureHeader(); },
    measureHeader() {
      const menu = wx.getMenuButtonBoundingClientRect();
      const {windowWidth,statusBarHeight} = wx.getWindowInfo();
      const navTop = menu && menu.top && menu.height ? Math.max(0,menu.top+(menu.height-44)/2) : statusBarHeight || 24;
      const navRight = menu && menu.left ? windowWidth-menu.left+4 : 98;
      this.setData({ navTop,navRight });
    },
    onShow() {
      const app = getApp();
      const pending = app.globalData.pendingItem;
      if (pending && pending.kind === kind) {
        app.globalData.pendingItem = null;
        if (pending.removed) {
          this.setData({ deleting:pending.removed });
          setTimeout(() => {
            this.setData({ deleting:'' });
            this.refreshFromStorage();
          },230);
          ui.toast(pending.message);
          return;
        }
        this.setData({ tag:'', status:'', hidden:{}, date:pending.date || store.getTodayStr(),
          flash:pending.id || '' });
        if (pending.message) ui.toast(pending.message);
      }
      this.refreshFromStorage();
      if (task && pending && pending.kind === kind && pending.id) wx.nextTick(() => this.revealSaved());
    },
    onHide() { this.setData({ flash:'', panel:'' }); },
    onResize() {
      if (task) return;
      this.measureHeader();
      wx.nextTick(()=>this.fitCalendar());
    },
    revealSaved() {
      this.createSelectorQuery().select('.row.arrive').boundingClientRect().select('.fab').boundingClientRect()
        .selectViewport().scrollOffset().exec(([row, button, view]) => {
          if (!row || !button || !view) return;
          const top = row.top + view.scrollTop;
          if (top + row.height < button.top) wx.pageScrollTo({ scrollTop:0,duration:220 });
          else if (row.top<40 || row.bottom>button.top) wx.pageScrollTo({ scrollTop:Math.max(0,top-48),duration:220 });
        });
    },
    fitCalendar() {
      // 原生 tabBar 和导航栏的实际高度因设备而异，按可用区域计算，给按钮留白。
      this.createSelectorQuery().select('.calendar').boundingClientRect()
        .select('.fab').boundingClientRect().selectViewport().scrollOffset()
        .exec(([box, button, view]) => {
          if (!box || !button || !view || task || !box.width) return;
          const available = button.top - box.top - view.scrollTop;
          const height = Math.max(104,Math.min(170,Math.floor((available*702/box.width-26)/this.data.weeks)));
          if (height !== this.data.cellHeight) {
            this.setData({ cellHeight:height });
            this.refreshFromStorage();
          }
        });
    },
    refreshFromStorage() {
      const tags = store.getTags();
      const people = store.getContacts();
      const tag = tags.some(t=>t.id===this.data.tag) ? this.data.tag : '';
      const filterItems = [{key:'',label:'全部'}, ...tags.map(t=>({key:t.id,label:t.name,color:t.color}))];
      const filterIndex = filterItems.findIndex(t=>t.key===tag);
      const matches = item=>!tag || item.tagIds.includes(tag);
      const tasks = store.getTasks().filter(matches).map(t=>ui.decorate(t,'tasks',tags,people)).sort(byState);
      if (task) {
        const rows = tasks.filter(t=>!this.data.status || t.status===this.data.status);
        const groups = taskGroups(rows,tags).filter(group=>!tag || group.id===tag);
        this.setData({tag,filterItems,filterIndex,groups,count:store.getStats().todayStartCount});
        return;
      }
      const today = store.getTodayStr();
      const date = this.data.date || today;
      const schedules = store.getSchedules().filter(matches).map(s=>ui.decorate(s,'schedules',tags,people)).sort(dateOrder);
      const data = { date,tag,filterItems,filterIndex,reminders:reminders(schedules,today),
        ...calendar(date,schedules.sort(byState),tasks,today,this.data.cellHeight) };
      if (this.data.panel==='reminders' && !data.reminders.length) data.panel='';
      const measure = this.data.weeks!==data.weeks;
      this.setData(data, () => { if (measure) this.fitCalendar(); });
    },
    selectFilter(e) {
      this.setData({ tag:e.currentTarget.dataset.key, hidden:{}, flash:'' });
      this.refreshFromStorage();
    },
    filter(e) {
      this.setData({ status:e.currentTarget.dataset.id, flash:'' });
      this.refreshFromStorage();
    },
    fold(e) {
      const key = e.currentTarget.dataset.id;
      this.setData({ hidden:{ ...this.data.hidden, [key]: !this.data.hidden[key] } });
    },
    selectDay(e) {
      this.setData({ date:e.currentTarget.dataset.date, flash:'' });
      this.refreshFromStorage();
      this.revealDay();
    },
    revealDay() { this.setData({panel:'day'}); },
    revealReminders() { this.setData({panel:'reminders'}); },
    closePanel() { this.setData({panel:''}); },
    stopTap() {},
    pickMonth(e) {
      const month = e.detail.value.slice(0,7);
      const today = store.getTodayStr();
      this.goToDate(month===today.slice(0,7) ? today : month+'-01');
    },
    beginSwipe(e) {
      this.touch = e.touches.length===1 ? e.touches[0] : null;
    },
    endSwipe(e) {
      const start = this.touch;
      this.touch = null;
      if (!start || !e.changedTouches.length) return;
      const end = e.changedTouches[0];
      const delta = end.clientX-start.clientX;
      if (Math.abs(delta)>48 && Math.abs(delta)>1.5*Math.abs(end.clientY-start.clientY)) {
        this.moveMonth(delta<0 ? 1 : -1);
      }
    },
    shiftMonth(e) { this.moveMonth(Number(e.currentTarget.dataset.step)); },
    moveMonth(step) {
      const [year,month] = this.data.date.split('-').map(Number);
      const next = new Date(year,month-1+step,1);
      if (step && (next.getFullYear()<1900 || next.getFullYear()>2100)) return;
      this.goToDate(step ? store.formatDateYMD(next) : store.getTodayStr());
    },
    goToDate(date) {
      this.setData({date, flash:'', panel:''});
      this.refreshFromStorage();
      wx.pageScrollTo({scrollTop:0,duration:150});
    },
    add() {
      ui.edit(kind, !task ? { date:this.data.date } : {});
    },
    openEntry(e) {
      ui.edit(kind,{ id:e.currentTarget.dataset.id });
    },
    check(e) {
      if (this.data.checking) return;
      const { id } = e.currentTarget.dataset;
      const item = store.toggleEntry(kind,id);
      if (!item) return;
      this.setData({ checking:id, checkValue:task ? item.status === 'done' : item.done });
      setTimeout(() => {
        this.setData({ checking:'' });
        this.refreshFromStorage();
      },230);
    },
    practice(e) {
      const event = store.getScheduleById(e.currentTarget.dataset.id);
      if (!event) return;
      const linked = store.getTaskById(event.linkedTaskId);
      if (linked) return ui.start(linked.id);
      const item = store.writeEntry('tasks',{
        title:'练习 · ' + event.title, tagIds:event.tagIds, contactIds:event.contactIds,
        linkedScheduleId:event.id
      });
      ui.start(item.id);
    },
    start(e) { ui.start(e.currentTarget.dataset.id); },
    dismiss(e) {
      const today = store.getTodayStr();
      const keys = store.getSettings().hiddenReminders.filter(k => k.endsWith(today));
      store.updateSettings({ hiddenReminders:keys.concat(e.currentTarget.dataset.id + today) });
      this.refreshFromStorage();
    }
  };
};
