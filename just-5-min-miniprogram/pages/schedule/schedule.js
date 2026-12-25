const storage = require('../../utils/storage');
const breakdown = require('../../utils/breakdown');

const app = getApp();

Component({
  data: {monthMode:true,
    year: 2026,
    month: 12,
    weekdays: ['日', '一', '二', '三', '四', '五', '六'],
    tagList: storage.SCHEDULE_TAGS,
    urgencyList: storage.URGENCY_LEVELS,
    activeTag: 'all',
    selectedDate: '',
    selectedDateLabel: '',
    calendarDays: [],
    selectedEvents: [],
    showAddModal: false,
    formTitle: '',
    formDate: '',
    formTagKey: 'homework',
    formCustomTag: '',
    formUrgency: 'medium'
  },

  lifetimes:{attached(){this.initCalendar();this.renderCalendar();}},
  pageLifetimes:{show(){if(this.data.selectedDate)this.renderCalendar();}},
  methods:{
  initCalendar() {
    const now = new Date();
    const today = storage.formatDateYMD(now);
    this.setData({
      year: now.getFullYear(),
      month: now.getMonth() + 1,
      selectedDate: today,
      formDate: today
    });
  },

  onShow() {
    this.renderCalendar();
  },

  formatDateLabel(dateStr) {
    if (!dateStr) return '';
    const parts = dateStr.split('-');
    if (parts.length !== 3) return dateStr;
    const isToday = dateStr === storage.getTodayStr();
    return `${Number(parts[1])}月${Number(parts[2])}日${isToday ? ' · 今天' : ''}`;
  },

  decorateEvent(ev) {
    const tagMeta = storage.getTagMeta(ev.tagKey, ev.tagLabel);
    const uMeta = storage.URGENCY_MAP[ev.urgency] || storage.URGENCY_MAP.medium;
    return Object.assign({}, ev, {
      bg: tagMeta.bg,
      color: tagMeta.color,
      tagLabel: ev.tagLabel || tagMeta.label,
      urgencyLabel: uMeta.label,
      urgencyColor: uMeta.color,
      urgencyBg: uMeta.bg
    });
  },

  renderCalendar() {
    const { year, month, activeTag, selectedDate } = this.data;
    const todayStr = storage.getTodayStr();
    const allSchedules = storage.getSchedules();

    const filtered =
      activeTag === 'all'
        ? allSchedules
        : allSchedules.filter((item) => item.tagKey === activeTag);

    // 按日期分桶并按紧急度排序
    const urgencyRank = { high: 0, medium: 1, low: 2 };
    const byDate = {};
    filtered.forEach((ev) => {
      if (!byDate[ev.date]) byDate[ev.date] = [];
      byDate[ev.date].push(this.decorateEvent(ev));
    });
    Object.keys(byDate).forEach((d) => {
      byDate[d].sort((a, b) => {
        if (a.done !== b.done) return a.done ? 1 : -1;
        return (urgencyRank[a.urgency] ?? 1) - (urgencyRank[b.urgency] ?? 1);
      });
    });

    // 构造 42 格月视图（周日开头，对齐参考图）
    const firstDayOfMonth = new Date(year, month - 1, 1);
    const startWeekday = firstDayOfMonth.getDay();
    const gridStart = new Date(year, month - 1, 1 - startWeekday);

    const calendarDays = [];
    for (let i = 0; i < 42; i++) {
      const cur = new Date(gridStart.getFullYear(), gridStart.getMonth(), gridStart.getDate() + i);
      const dateStr = storage.formatDateYMD(cur);
      const events = byDate[dateStr] || [];
      calendarDays.push({
        dateStr,
        day: cur.getDate(),
        inMonth: cur.getMonth() + 1 === month,
        isToday: dateStr === todayStr,
        visibleEvents: events.slice(0, 2),
        extraCount: events.length > 2 ? events.length - 2 : 0
      });
    }

    const activeDate = selectedDate || todayStr;
    this.setData({
      calendarDays: this.data.monthMode ? calendarDays : calendarDays.filter((c,k)=>Math.floor(k/7)===Math.floor(calendarDays.findIndex(d=>d.dateStr===activeDate)/7)),
      selectedDate: activeDate,
      selectedDateLabel: this.formatDateLabel(activeDate),
      selectedEvents: byDate[activeDate] || []
    });
  },

  toggleMonth(){this.setData({monthMode:!this.data.monthMode},()=>this.renderCalendar());},
  shift(delta){
    const [y,m,d]=this.data.selectedDate.split('-').map(Number);
    const date=this.data.monthMode?new Date(y,m-1+delta,1):new Date(y,m-1,d+7*delta);
    this.setData({year:date.getFullYear(),month:date.getMonth()+1,selectedDate:storage.formatDateYMD(date)},()=>this.renderCalendar());
  },
  onPrevMonth(){this.shift(-1);},
  onNextMonth(){this.shift(1);},

  onJumpToday() {
    const now = new Date();
    const today = storage.formatDateYMD(now);
    this.setData(
      {
        year: now.getFullYear(),
        month: now.getMonth() + 1,
        selectedDate: today
      },
      () => this.renderCalendar()
    );
  },

  onSelectFilterTag(e) {
    const tag = e.currentTarget.dataset.tag;
    this.setData({ activeTag: tag }, () => this.renderCalendar());
  },

  onSelectDate(e) {
    const dateStr = e.currentTarget.dataset.date;
    const parts = dateStr.split('-').map(Number);
    this.setData(
      {
        year: parts[0],
        month: parts[1],
        selectedDate: dateStr
      },
      () => {
          this.renderCalendar();
          wx.nextTick(() => {
            this.createSelectorQuery().select('.day-panel').boundingClientRect()
              .selectViewport().scrollOffset().exec(([rect, scroll]) => {
                if (!rect || !scroll) return;
                const height = wx.getWindowInfo().windowHeight;
                const delta = Math.min(rect.top - 12, rect.bottom + 16 - height);
                if (delta > 0) wx.pageScrollTo({scrollTop:scroll.scrollTop + delta, duration:220});
              });
          });
        }
    );
  },

  openAddModal() {
    this.setData({
      showAddModal: true,
      formTitle: '',
      formDate: this.data.selectedDate || storage.getTodayStr(),
      formTagKey: 'homework',
      formCustomTag: '',
      formUrgency: 'medium'
    });
  },

  closeAddModal() {
    this.setData({ showAddModal: false });
  },

  noop() {},

  onFormTitleInput(e) {
    this.setData({ formTitle: e.detail.value || '' });
  },

  onFormDateChange(e) {
    this.setData({ formDate: e.detail.value });
  },

  onPickTag(e) {
    this.setData({ formTagKey: e.currentTarget.dataset.key });
  },

  onFormCustomTagInput(e) {
    this.setData({ formCustomTag: e.detail.value || '' });
  },

  onPickUrgency(e) {
    this.setData({ formUrgency: e.currentTarget.dataset.key });
  },

  onConfirmAdd() {
    const title = (this.data.formTitle || '').trim();
    if (!title) {
      wx.showToast({ title: '先写下事项名', icon: 'none' });
      return;
    }

    const customTag = (this.data.formCustomTag || '').trim();
    const tagKey = this.data.formTagKey === 'custom' ? (customTag || 'custom') : this.data.formTagKey;

    storage.createScheduleItem({
      title,
      date: this.data.formDate || this.data.selectedDate,
      tagKey,
      customTag,
      urgency: this.data.formUrgency
    });

    const parts = (this.data.formDate || this.data.selectedDate).split('-').map(Number);
    this.setData(
      {
        showAddModal: false,
        year: parts[0],
        month: parts[1],
        selectedDate: this.data.formDate || this.data.selectedDate
      },
      () => this.renderCalendar()
    );

    wx.showToast({ title: '已记录', icon: 'none' });
  },

  onToggleDone(e) {
    const id = e.currentTarget.dataset.id;
    storage.toggleScheduleDone(id);
    this.renderCalendar();
  },

  onDeleteEvent(e) {
    const id = e.currentTarget.dataset.id;
    storage.deleteScheduleItem(id);
    this.renderCalendar();
  },

  onStartFiveMin(e) {
    const id = e.currentTarget.dataset.id;
    const item = this.data.selectedEvents.find((ev) => ev.id === id);
    if (!item) return;

    const res = breakdown.breakDownByTemplate(item.title);
    const task = storage.getTasks().find(t=>t.title===item.title && t.status!=="done") || storage.createTask({
      title: item.title,
      category: item.tagLabel || res.category,
      steps: res.steps,
      ifThen: res.suggestedIfThen
    });

    app.setActiveTaskId(task.id);
    wx.navigateTo({ url: '/pages/timer/timer' });
  }
  }
});
