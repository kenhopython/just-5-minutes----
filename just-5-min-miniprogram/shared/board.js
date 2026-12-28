const store = require('../utils/storage');
const ui = require('../utils/ui');
const week = ['日','一','二','三','四','五','六'];
const modes = ['日历','清单'];
const statuses = [
  { id: '', name: '全部' }, { id: 'todo', name: '待开始' },
  { id: 'started', name: '已开始' }, { id: 'done', name: '已完成' }
];
const dateOrder = (a,b) => a.date.localeCompare(b.date) || (a.time || '').localeCompare(b.time || '');
const byState = (a,b) => Number(a.finished) - Number(b.finished);

function calendar(date, rows, secondary, today, cellHeight) {
  const [y,m] = date.split('-').map(Number);
  const first = new Date(y,m-1,1);
  const limit = cellHeight < 122 ? 1 : 2;
  const grid = [];
  const current = rows.filter(r => r.date === date);
  const related = secondary.filter(r => r.date === date ||
    current.some(primary => primary.linkedTaskId === r.id || primary.linkedScheduleId === r.id));
  for (let i = 0; i < 42; i++) {
    const day = store.addDaysYMD(first,i-first.getDay());
    const items = rows.filter(r => r.date === day);
    const ghosts = secondary.filter(r => r.date === day);
    grid.push({
      day, num: Number(day.slice(-2)), outside: day.slice(0,7) !== date.slice(0,7),
      today: day === today, selected: day === date, related: ghosts.length > 0,
      ghostTitle:ghosts.length && items.length<=1 ? ghosts[0].title : '',
      items: items.slice(0,limit).map(row => ({
        id: row.id, title: row.title, color: row.color, finished: row.finished
      })), extra: Math.max(items.length-limit,0)
    });
  }
  return { grid, cellHeight, current, related, hasGhosts:grid.some(cell=>cell.related), monthLabel: y + '年' + m + '月',
    dateLabel: ui.displayDate(date) + (date === today ? ' · 今天' : '') };
}

function taskGroups(rows,tags) {
  return tags.concat({ id:'untagged', name:'未设标签', color:'#91897F' }).map(tag => ({
    ...tag, rows: rows.filter(t => tag.id === 'untagged' ? !t.tagIds.length : t.tagIds.includes(tag.id))
  })).filter(g => g.rows.length);
}

function scheduleGroups(rows, today) {
  const now = new Date();
  const tomorrow = store.addDaysYMD(now,1);
  const sunday = store.addDaysYMD(now,(7 - now.getDay()) % 7);
  const groups = ['今天','明天','本周','之后','更早','已完成'].map(name => ({ name, id:name, rows:[] }));
  for (const row of rows) {
    const index = row.finished ? 5 : row.date < today ? 4 : row.date === today ? 0
      : row.date === tomorrow ? 1 : row.date <= sunday ? 2 : 3;
    groups[index].rows.push(row);
  }
  return groups.filter(g => g.rows.length);
}

function reminders(events, today) {
  const prefs = store.getSettings();
  if (!prefs.reminders) return [];
  const tomorrow = store.addDaysYMD(new Date(),1);
  return events.filter(e => !e.finished && (e.date === today || e.date === tomorrow)
    && e.labels.some(tag => ['exam','homework'].includes(tag.id) || /测验|作业|考试/.test(tag.name))
    && !prefs.hiddenReminders.includes(e.id + today))
    .slice(0,2).map(e => ({ id:e.id, label:(e.date === today ? '今天' : '明天') + ' · ' + e.title }));
}

module.exports = function createBoard(name) {
  const task = name === 'tasks';
  const kind = task ? 'tasks' : 'schedules';
  return {
    data: {
      task, kind, modes: task ? modes.slice().reverse() : modes, week, statuses,
      isCalendar: !task, status:'', tag:'', date:'', grid:[], groups:[], current:[], related:[], cellHeight:108,
      tags:[], reminders:[], hidden:{}, flash:'', checking:'', checkValue:false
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
      if (pending && pending.kind === kind && pending.id) {
        if (this.data.isCalendar) this.revealDay();
        else wx.nextTick(() => this.revealSaved());
      }
    },
    onHide() { this.setData({ flash:'' }); },
    onResize() { if (this.data.isCalendar) this.fitCalendar(); },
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
          if (!box || !button || !view || !this.data.isCalendar || !box.width) return;
          const available = button.top - box.top - view.scrollTop;
          const height = Math.max(96, Math.min(130, Math.floor((available * 702 / box.width - 16) / 6)));
          if (height !== this.data.cellHeight) {
            this.setData({ cellHeight:height });
            this.refreshFromStorage();
          }
        });
    },
    refreshFromStorage() {
      const tags = store.getTags();
      const people = store.getContacts();
      const today = store.getTodayStr();
      const date = this.data.date || today;
      const tag = tags.some(t => t.id === this.data.tag) ? this.data.tag : '';
      const tasks = store.getTasks().map(t => ui.decorate(t,'tasks',tags,people)).sort(byState);
      const schedules = store.getSchedules().map(s => ui.decorate(s,'schedules',tags,people)).sort(dateOrder);
      const rows = task ? tasks.filter(t => !this.data.status || t.status === this.data.status)
        : schedules.filter(s => !tag || s.tagIds.includes(tag));
      const secondary = task ? schedules : tasks;
      const data = { date, tag, tags, count:store.getStats().todayStartCount,
        reminders:task ? [] : reminders(schedules,today), groups:[], current:[], grid:[], related:[] };
      if (this.data.isCalendar) {
        Object.assign(data, calendar(date,rows.slice().sort(byState),secondary,today,this.data.cellHeight));
      } else {
        data.groups = task ? taskGroups(rows,tags) : scheduleGroups(rows,today);
        const until = store.addDaysYMD(new Date(),7);
        data.related = secondary.filter(r => !r.finished &&
          (r.date >= today && r.date <= until || r.linkedScheduleId || r.linkedTaskId || !task && r.date < today));
      }
      const measure = this.data.isCalendar && (!this.data.grid.length || this.data.reminders.length !== data.reminders.length);
      this.setData(data, () => { if (measure) this.fitCalendar(); });
    },
    changeView(e) {
      const isCalendar = e.currentTarget.dataset.mode === '日历';
      this.setData({ isCalendar, flash:'' });
      this.refreshFromStorage();
    },
    filter(e) {
      this.setData({ [task ? 'status' : 'tag']:e.currentTarget.dataset.id, flash:'' });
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
    revealDay() {
      wx.nextTick(() => wx.pageScrollTo({ selector:'.day-detail', duration:240 }));
    },
    shiftMonth(e) {
      const step = Number(e.currentTarget.dataset.step);
      const [year,month] = this.data.date.split('-').map(Number);
      const date = step ? store.formatDateYMD(new Date(year,month-1+step,1)) : store.getTodayStr();
      this.setData({ date, flash:'' });
      this.refreshFromStorage();
    },
    add() {
      ui.edit(kind, this.data.isCalendar ? { date:this.data.date } : {});
    },
    openEntry(e) {
      const { id, kind:target } = e.currentTarget.dataset;
      ui.edit(target,{ id });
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
