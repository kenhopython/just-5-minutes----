const storage = require('../../utils/storage');
const breakdown = require('../../utils/breakdown');

const app = getApp();

const CATEGORY_PRESETS = [
  { key: '测验', label: '测验', dot: '#D96B66', bg: '#FADBD8', color: '#A93226' },
  { key: '作业', label: '作业', dot: '#D98A36', bg: '#FCEBD2', color: '#B06518' },
  { key: '背诵', label: '背诵', dot: '#9A6ED4', bg: '#EADCF8', color: '#6C3FA0' },
  { key: '写作', label: '写作', dot: '#B86B6B', bg: '#FBECEC', color: '#9E4B4B' },
  { key: '复习', label: '复习', dot: '#5B8EC9', bg: '#DCEAF7', color: '#2F6690' },
  { key: '日常', label: '日常', dot: '#5A8A73', bg: '#DCF0E5', color: '#356E53' },
  { key: '微启动', label: '微启动', dot: '#5A8A73', bg: '#E8F3ED', color: '#48745F' }
];

const CATEGORY_ORDER = {};
const CATEGORY_STYLE = {};
CATEGORY_PRESETS.forEach((c, idx) => {
  CATEGORY_ORDER[c.key] = idx;
  CATEGORY_STYLE[c.key] = c;
});

function getCategoryStyle(name) {
  if (CATEGORY_STYLE[name]) return CATEGORY_STYLE[name];
  return { key: name || '其他', label: name || '其他', dot: '#8B8278', bg: '#EFECE7', color: '#5C534A' };
}

Page({
  data: {
    calendar: true,
    stats: {
      todayStartCount: 0,
      completedCount: 0,
      focusMinutes: 0
    },
    allTasks: [],
    filteredTasks: [],
    groupedTasks: [],
    collapsedMap: {},
    activeFilter: 'all',
    counts: {
      todo: 0,
      started: 0,
      done: 0
    },
    categoryOptions: CATEGORY_PRESETS.slice(0, 6),
    showCreateModal: false,
    newTitle: '',
    newCondition: '',
    newAction: '',
    newCategory: '',
    categoryPickedManually: false,
    newSteps: [],
    conditionPresets: ['今晚8点坐到书桌前', '洗完澡回到房间', '吃完饭坐下来'],
    actionPresets: ['翻开练习册第一页', '新建空白文档写标题', '只读前 3 行']
  },

  selectPlan(e){this.setData({calendar:e.currentTarget.dataset.mode==='calendar'});},
  expandTask(e){const id=e.currentTarget.dataset.id;this.setData({opened:this.data.opened===id?'':id});},
  onShow() {
    this.setData({calendar:true});
    wx.pageScrollTo({scrollTop:0,duration:0});
    this.loadData();
  },

  loadData() {
    const tasks = storage.getTasks();
    const stats = storage.getStats();

    // 排序：已开始 > 待开始 > 已完成，让“动起来了”排在最显眼的位置
    const order = { started: 0, todo: 1, done: 2 };
    const sorted = tasks.slice().sort((a, b) => {
      const diff = (order[a.status] ?? 1) - (order[b.status] ?? 1);
      if (diff !== 0) return diff;
      return (b.createdAt || 0) - (a.createdAt || 0);
    });

    const counts = {
      todo: sorted.filter((t) => t.status === 'todo').length,
      started: sorted.filter((t) => t.status === 'started').length,
      done: sorted.filter((t) => t.status === 'done').length
    };

    this.setData(
      {
        stats,
        allTasks: sorted,
        counts
      },
      () => this.applyFilter()
    );
  },

  applyFilter() {
    const { allTasks, activeFilter, collapsedMap } = this.data;
    const filteredTasks =
      activeFilter === 'all'
        ? allTasks
        : allTasks.filter((t) => t.status === activeFilter);

    // 按分类分组
    const bucketMap = {};
    filteredTasks.forEach((task) => {
      const cat = (task.category || '').trim() || '微启动';
      if (!bucketMap[cat]) {
        const style = getCategoryStyle(cat);
        bucketMap[cat] = {
          category: cat,
          dot: style.dot,
          bg: style.bg,
          color: style.color,
          collapsed: !!collapsedMap[cat],
          tasks: []
        };
      }
      const step=(task.steps||[]).find(s=>!s.done);
      bucketMap[cat].tasks.push({...task, nextText:step?step.text:''});
    });

    const groupedTasks = Object.keys(bucketMap)
      .map((k) => bucketMap[k])
      .sort((a, b) => {
        const oa = CATEGORY_ORDER[a.category] ?? 99;
        const ob = CATEGORY_ORDER[b.category] ?? 99;
        if (oa !== ob) return oa - ob;
        return a.category.localeCompare(b.category);
      });

    this.setData({ filteredTasks, groupedTasks });
  },

  onToggleGroup(e) {
    const cat = e.currentTarget.dataset.category;
    const nextMap = Object.assign({}, this.data.collapsedMap);
    nextMap[cat] = !nextMap[cat];
    this.setData({ collapsedMap: nextMap }, () => this.applyFilter());
  },

  onChangeFilter(e) {
    const filter = e.currentTarget.dataset.filter;
    this.setData({ activeFilter: filter }, () => this.applyFilter());
  },

  onToggleStep(e) {
    const { id, index } = e.currentTarget.dataset;
    storage.toggleTaskStep(id, Number(index));
    this.loadData();
  },

  onMarkDone(e) {
    const id = e.currentTarget.dataset.id;
    const task = storage.getTaskById(id);
    if (!task) return;
    wx.removeStorageSync('just5_resume_'+id);
    storage.updateTask(id, {
      status: 'done',
      completedAt: Date.now()
    });
    const stats = storage.getStats();
    stats.completedCount += 1;
    storage.saveStats(stats);
    wx.showToast({
      title: '已完成',
      icon: 'none'
    });
    this.loadData();
  },

  onGoTimer(e) {
    const id = e.currentTarget.dataset.id;
    app.setActiveTaskId(id);
    wx.navigateTo({
      url: '/pages/timer/timer'
    });
  },

  onDeleteTask(e) {
    const id = e.currentTarget.dataset.id;
    wx.showModal({
      title: '移出清单？',
      content: '不需要的事随时可以放手。',
      confirmText: '移出',
      confirmColor: '#4E7A65',
      success: (res) => {
        if (res.confirm) {
          wx.removeStorageSync('just5_resume_'+id);
          storage.deleteTask(id);
          if (app.getActiveTaskId() === id) {
            app.setActiveTaskId('');
          }
          this.loadData();
        }
      }
    });
  },

  openCreateModal() {
    this.setData({
      showCreateModal: true,
      newTitle: '',
      newCondition: '',
      newAction: '',
      newCategory: '',
      categoryPickedManually: false,
      newSteps: []
    });
  },

  closeCreateModal() {
    this.setData({ showCreateModal: false });
  },

  noop() {},

  onNewTitleInput(e) {
    const val = e.detail.value || '';
    this.setData({ newTitle: val });
    const trimmed = val.trim();
    if (!trimmed) {
      this.setData({
        newSteps: [],
        newCategory: this.data.categoryPickedManually ? this.data.newCategory : ''
      });
      return;
    }
    const res = breakdown.breakDownByTemplate(trimmed);
    this.setData({
      newSteps: res.steps,
      newCategory: this.data.categoryPickedManually ? this.data.newCategory : res.category,
      newCondition: this.data.newCondition || res.suggestedIfThen.condition,
      newAction: this.data.newAction || res.suggestedIfThen.action
    });
  },

  onPickCategory(e) {
    const cat = e.currentTarget.dataset.category;
    this.setData({
      newCategory: cat,
      categoryPickedManually: true
    });
  },

  onNewConditionInput(e) {
    this.setData({ newCondition: e.detail.value || '' });
  },

  onNewActionInput(e) {
    this.setData({ newAction: e.detail.value || '' });
  },

  onPickCondition(e) {
    this.setData({ newCondition: e.currentTarget.dataset.val });
  },

  onPickAction(e) {
    this.setData({ newAction: e.currentTarget.dataset.val });
  },

  createTaskFromModal() {
    const title = (this.data.newTitle || '').trim();
    if (!title) {
      wx.showToast({ title: '先写下做什么', icon: 'none' });
      return null;
    }
    const res = breakdown.breakDownByTemplate(title);
    return storage.createTask({
      title,
      category: this.data.newCategory || res.category,
      steps: this.data.newSteps.length > 0 ? this.data.newSteps : res.steps,
      ifThen: {
        condition: this.data.newCondition || res.suggestedIfThen.condition,
        action: this.data.newAction || res.suggestedIfThen.action
      }
    });
  },

  onConfirmCreateOnly() {
    const task = this.createTaskFromModal();
    if (!task) return;
    this.setData({ showCreateModal: false });
    this.loadData();
    wx.showToast({ title: '已存清单', icon: 'none' });
  },

  onConfirmCreateAndStart() {
    const task = this.createTaskFromModal();
    if (!task) return;
    this.setData({ showCreateModal: false });
    app.setActiveTaskId(task.id);
    wx.navigateTo({
      url: '/pages/timer/timer'
    });
  }
});
