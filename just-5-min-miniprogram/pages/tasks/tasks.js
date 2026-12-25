const storage = require('../../utils/storage');
const breakdown = require('../../utils/breakdown');

const app = getApp();

Page({
  data: {
    stats: {
      todayStartCount: 0,
      completedCount: 0,
      focusMinutes: 0
    },
    allTasks: [],
    filteredTasks: [],
    activeFilter: 'all',
    counts: {
      todo: 0,
      started: 0,
      done: 0
    },
    showCreateModal: false,
    newTitle: '',
    newCondition: '',
    newAction: '',
    newCategory: '',
    newSteps: [],
    conditionPresets: ['今晚8点坐到书桌前', '洗完澡回到房间', '吃完饭坐下来'],
    actionPresets: ['翻开练习册第一页', '新建空白文档写标题', '只读前 3 行']
  },

  onShow() {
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
    const { allTasks, activeFilter } = this.data;
    const filteredTasks =
      activeFilter === 'all'
        ? allTasks
        : allTasks.filter((t) => t.status === activeFilter);
    this.setData({ filteredTasks });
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
    storage.updateTask(id, {
      status: 'done',
      completedAt: Date.now()
    });
    const stats = storage.getStats();
    stats.completedCount += 1;
    storage.saveStats(stats);
    wx.showToast({
      title: '完成啦，辛苦你了',
      icon: 'none'
    });
    this.loadData();
  },

  onGoTimer(e) {
    const id = e.currentTarget.dataset.id;
    app.setActiveTaskId(id);
    wx.switchTab({
      url: '/pages/timer/timer'
    });
  },

  onDeleteTask(e) {
    const id = e.currentTarget.dataset.id;
    wx.showModal({
      title: '移出清单？',
      content: '不想做或已经不需要的事，随时可以放手。',
      confirmText: '移出',
      confirmColor: '#4E7A65',
      success: (res) => {
        if (res.confirm) {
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
      this.setData({ newSteps: [], newCategory: '' });
      return;
    }
    const res = breakdown.breakDownByTemplate(trimmed);
    this.setData({
      newSteps: res.steps,
      newCategory: res.category,
      newCondition: this.data.newCondition || res.suggestedIfThen.condition,
      newAction: this.data.newAction || res.suggestedIfThen.action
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
      wx.showToast({ title: '先写一下是什么事吧', icon: 'none' });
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
    wx.showToast({ title: '已放进清单', icon: 'none' });
  },

  onConfirmCreateAndStart() {
    const task = this.createTaskFromModal();
    if (!task) return;
    this.setData({ showCreateModal: false });
    app.setActiveTaskId(task.id);
    wx.switchTab({
      url: '/pages/timer/timer'
    });
  }
});
