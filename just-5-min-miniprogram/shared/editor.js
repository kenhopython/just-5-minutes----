const store = require('../utils/storage');
const ui = require('../utils/ui');
const breakdown = require('../utils/breakdown');

const blankStep = () => ({ text:'', done:false });
function validDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y,m,d] = value.split('-').map(Number);
  return store.formatDateYMD(new Date(y,m-1,d)) === value;
}
function readTime(raw) {
  const time = ui.decode(raw);
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(time) ? time : '';
}
function selected(rows, ids) {
  return rows.map(item => ({ ...item, checked:ids.includes(item.id), initial:item.name.slice(0,1) }));
}

module.exports = function editor(name) {
  const task = name === 'task-edit';
  const kind = task ? 'tasks' : 'schedules';
  const link = task ? 'linkedScheduleId' : 'linkedTaskId';
  const otherTitle = task ? '日程' : '事项';
  const lookup = task ? store.getTaskById : store.getScheduleById;
  return {
    data: {
      task, title:'', ready:false, editing:false, focus:false, completed:false, leaving:false,
      date:'', today:'', time:'', endTime:'', placeName:'', placeId:'', notes:'',
      urgency:'medium', levels:store.URGENCY_LEVELS, tags:[], people:[], contactsOpen:false, more:false,
      placeOptions:[], placeIndex:0, linkOptions:[], linkIndex:0, otherTitle, selectedCount:0,
      stepsEnabled:false, steps:[blankStep()], stepCounts:[1,2,3,4,5], loading:false, source:'',
      condition:'', action:'', saving:false
    },
    onLoad(params) {
      const localId = params.shared ? '' : params.id;
      const row = localId ? lookup(localId) : null;
      if (localId && !row) { this.missing = true; ui.tab(kind,{message:'条目已移除'}); return; }
      const today = store.getTodayStr();
      const date = ui.decode(params.date);
      const time = readTime(params.time);
      const endTime = readTime(params.endTime);
      const title = row ? row.title : ui.decode(params.title).slice(0,80);
      const place = !params.shared && store.getPlaces().find(p => String(p.id) === params.placeId);
      this.itemId = row ? row.id : '';
      this.linkId = row ? row[link] || '' : '';
      this.tagIds = row ? row.tagIds : (!task && place ? [store.studyTag()] : []);
      this.contactIds = row ? row.contactIds : [];
      this.setData({
        today, title, ready:!!title.trim(), editing:!!row,
        date:row ? row.date || '' : validDate(date) ? date : task ? '' : today,
        time:row ? row.time || '' : time,
        endTime:row ? row.endTime || '' : time && endTime > time ? endTime : '',
        placeName:row ? row.placeName || '' : place ? place.name : '',
        placeId:row ? row.placeId || '' : place ? place.id : '',
        urgency:row && row.urgency || 'medium', notes:row && row.notes || '',
        completed:row ? (task ? row.status === 'done' : row.done) : false,
        stepsEnabled:!!(row && row.steps && row.steps.length),
        steps:row && row.steps && row.steps.length ? row.steps : [blankStep()],
        condition:row && row.ifThen && row.ifThen.condition || '',
        action:row && row.ifThen && row.ifThen.action || ''
      });
      if (row) wx.setNavigationBarTitle({ title: task ? '事项详情' : '日程详情' });
      if (params.shared) ui.toast('可另存为自己的条目');
    },
    onReady() { this.setData({ focus:true }); },
    onShow() {
      if (this.missing) return;
      if (this.itemId && !lookup(this.itemId)) { ui.tab(kind); return; }
      if (this.returning) {
        const item = lookup(this.itemId);
        this.setData({ steps:item.steps.length ? item.steps : [blankStep()], completed:item.status === 'done' });
        this.returning = false;
      }
      this.refreshFromStorage();
    },
    refreshFromStorage() {
      if (this.missing) return;
      const tags = store.getTags();
      const people = store.getContacts();
      this.tagIds = this.tagIds.filter(id => tags.some(t => t.id === id));
      this.contactIds = this.contactIds.filter(id => people.some(c => c.id === id));
      const placeOptions = [{ id:'', name:'手动输入' }].concat(store.getPlaces());
      const links = task ? store.getSchedules() : store.getTasks();
      const linkOptions = [{ id:'', name:'不关联' }].concat(links.map(r => ({
        id:r.id, name:(r.date ? ui.displayDate(r.date) + ' · ' : '') + r.title,
        bound:r[task ? 'linkedTaskId' : 'linkedScheduleId']
      })));
      if (!linkOptions.some(o => o.id === this.linkId)) this.linkId = '';
      this.setData({ tags:selected(tags,this.tagIds), people:selected(people,this.contactIds),
        selectedCount:this.contactIds.length, placeOptions, linkOptions,
        placeIndex:Math.max(0,placeOptions.findIndex(p => p.id === this.data.placeId)),
        linkIndex:linkOptions.findIndex(o => o.id === this.linkId) });
    },
    field(e) {
      const key = e.currentTarget.dataset.key;
      const value = e.detail.value;
      const update = { [key]:value };
      if (key === 'title') update.ready = !!value.trim();
      if (key === 'placeName') { update.placeId = ''; update.placeIndex = 0; }
      if (key === 'time' && value >= this.data.endTime) update.endTime = '';
      this.setData(update);
    },
    fold(e) { const key = e.currentTarget.dataset.key; this.setData({ [key]:!this.data[key] }); },
    tag(e) {
      this.tagIds = ui.toggle(this.tagIds, e.currentTarget.dataset.id);
      this.setData({ tags:selected(this.data.tags,this.tagIds) });
    },
    person(e) {
      this.contactIds = ui.toggle(this.contactIds, e.currentTarget.dataset.id);
      this.setData({ people:selected(this.data.people,this.contactIds), selectedCount:this.contactIds.length });
    },
    manageTags() { wx.navigateTo({ url:'/pages/tag-manage/tag-manage' }); },
    managePeople() { wx.navigateTo({ url:'/pages/contacts/contacts' }); },
    pickUrgency(e) { this.setData({ urgency:e.currentTarget.dataset.key }); },
    clearDate() { this.setData({ date:'' }); },
    clearTime() { this.setData({ time:'', endTime:'' }); },
    clearEnd() { this.setData({ endTime:'' }); },
    pickPlace(e) {
      const placeIndex = Number(e.detail.value);
      const place = this.data.placeOptions[placeIndex];
      this.setData({ placeIndex, placeName:place.id ? place.name : '', placeId:place.id });
    },
    pickLink(e) {
      const linkIndex = Number(e.detail.value);
      const option = this.data.linkOptions[linkIndex];
      const apply = () => { this.linkId = option.id; this.setData({ linkIndex }); };
      if (option.bound && option.bound !== this.itemId) {
        ui.confirm('更换关联？','对方原有的关联会解除。','更换',apply);
      } else apply();
    },
    stepMode(e) { this.setData({ stepsEnabled:!!Number(e.currentTarget.dataset.value) }); },
    stepCount(e) {
      const n = Number(e.currentTarget.dataset.value);
      const steps = this.data.steps.slice(0,n);
      while (steps.length < n) steps.push(blankStep());
      const apply = () => this.setData({ steps });
      if (this.data.steps.slice(n).some(s => s.text.trim())) {
        ui.confirm('减少步骤？','超出步数的内容将被移除。','移除',apply);
      } else apply();
    },
    stepText(e) {
      const steps = this.data.steps.slice();
      steps[e.currentTarget.dataset.index] = { text:e.detail.value, done:false };
      this.setData({ steps });
    },
    changeStep(e) {
      const { index, direction } = e.currentTarget.dataset;
      const steps = this.data.steps.slice();
      const i = Number(index);
      if (direction === 'remove') {
        if (steps.length === 1) steps[0] = blankStep();
        else steps.splice(i,1);
      } else {
        const j = i + Number(direction);
        if (!steps[j]) return;
        [steps[i],steps[j]] = [steps[j],steps[i]];
      }
      this.setData({ steps });
    },
    stepDone(e) {
      const steps = this.data.steps.slice();
      const i = Number(e.currentTarget.dataset.index);
      if (steps[i].text.trim()) { steps[i].done = !steps[i].done; this.setData({ steps }); }
    },
    suggest() {
      if (!this.data.ready || this.data.loading) return;
      const request = async () => {
        const title = this.data.title.trim();
        const before = JSON.stringify(this.data.steps);
        this.setData({ loading:true });
        try {
          const res = await breakdown.breakDownWithAI(title);
          if (!this.data.stepsEnabled || title !== this.data.title.trim() || before !== JSON.stringify(this.data.steps)) return;
          this.setData({ steps:res.steps.slice(0,5).map(text => ({ text, done:false })),
            source:res.source === 'ai' ? 'AI 建议，可修改' : '本地建议，可修改' });
        } finally { this.setData({ loading:false }); }
      };
      if (this.data.steps.some(s => s.text.trim())) {
        ui.confirm('替换步骤？','新建议将替换目前的步骤。','替换',request);
      } else request();
    },
    toggleDone() {
      const row = store.toggleEntry(kind,this.itemId);
      if (row) this.setData({ completed:task ? row.status === 'done' : row.done });
    },
    remove() {
      ui.confirm('删除这条记录？','关联的其他记录将保留。','删除',() => {
        this.setData({ leaving:true });
        setTimeout(() => {
          store.writeEntry(kind,{ id:this.itemId },true);
          ui.tab(kind,{ removed:this.itemId, message:'已删除' });
        },220);
      });
    },
    save(e) {
      const d = this.data;
      if (!d.ready || d.saving || d.leaving) return;
      if (!task && d.time && d.endTime && d.endTime <= d.time) return ui.toast('结束时间要晚于开始');
      const start = e.currentTarget.dataset.mode === 'start';
      const entry = { title:d.title.trim(), date:d.date, tagIds:this.tagIds, contactIds:this.contactIds, [link]:this.linkId };
      if (this.itemId) entry.id = this.itemId;
      if (task) {
        entry.steps = d.stepsEnabled ? d.steps.filter(s => s.text.trim()).map(s => ({ text:s.text.trim(), done:s.done })) : [];
        entry.ifThen = { condition:d.condition.trim(), action:d.action.trim() };
        const old = this.itemId && lookup(this.itemId);
        if (entry.steps.some(s => s.done) && (!old || old.status === 'todo')) {
          entry.status = 'started';
          entry.startedAt = Date.now();
        }
      } else {
        Object.assign(entry, { time:d.time, endTime:d.endTime, urgency:d.urgency,
          placeName:d.placeName.trim(), placeId:d.placeId, notes:d.notes.trim() });
      }
      this.setData({ saving:true });
      try {
        const item = store.writeEntry(kind,entry);
        if (!item) return ui.toast('记录已移除');
        this.itemId = item.id;
        if (start) {
          this.returning = true;
          this.setData({ editing:true, focus:false });
          wx.setNavigationBarTitle({ title:'事项详情' });
          ui.start(item.id);
        } else {
          ui.tab(kind,{ id:item.id, date:item.date, message:d.editing ? '已保存' : task ? '已加入清单' : '已加入日程' });
        }
      } finally { this.setData({ saving:false }); }
    },
    onShareAppMessage() {
      const { title, date, time, endTime } = this.data;
      // 分享的是可另存的基本信息，不传本机 ID、联系人、位置或备注。
      return { title, path:ui.editPath(kind,{ title, date, time, endTime, shared:1 }) };
    }
  };
};
