const storage = require('../../utils/storage');
const breakdown = require('../../utils/breakdown');

const app = getApp();

Page({
  data: {
    taskTitle: '',
    quickExamples: ['写作业', '背单词', '写报告', '复习测验'],
    expanded: false, previewCategory: '',
    previewSteps: [],
    showIfThen: false,
    ifCondition: '',
    thenAction: '',
    todayStartCount: 0,
    upcomingReminders: [],
    latestStartedTask: null,
    latestFutureNote: null
  },

  onShow() {
    this.refreshHomeState();
  },

  refreshHomeState() {
    const stats = storage.getStats();
    const tasks = storage.getTasks();
    const profile = storage.getProfile();
    const upcomingReminders = storage.getUpcomingExamOrHomework(3).slice(0, 2);
    const latestStartedTask = tasks.find((t) => t.status === 'started') || null;
    const latestFutureNote =
      profile.futureNotes && profile.futureNotes.length > 0
        ? profile.futureNotes[0]
        : null;

    this.setData({
      todayStartCount: stats.todayStartCount || 0,
      upcomingReminders,
      latestStartedTask,
      latestFutureNote
    });
  },

  onPracticeUpcoming(e) {
    const id = e.currentTarget.dataset.id;
    const item = this.data.upcomingReminders.find((u) => u.id === id);
    if (!item) return;

    const existing = storage
      .getTasks()
      .find((t) => t.title === item.title && t.status !== 'done');

    let targetTask = existing;
    if (!targetTask) {
      const res = breakdown.breakDownByTemplate(item.title);
      targetTask = storage.createTask({
        title: item.title,
        category: item.kindLabel || res.category,
        steps: res.steps,
        ifThen: res.suggestedIfThen
      });
    }

    app.setActiveTaskId(targetTask.id);
    wx.navigateTo({
      url: '/pages/timer/timer'
    });
  },

  onInputTitle(e) {
    const value = e.detail.value || '';
    this.setData({ taskTitle: value });
    this.updateBreakdownPreview(value);
  },

  onTapExample(e) {
    const text = e.currentTarget.dataset.text;
    this.setData({ taskTitle: text });
    this.updateBreakdownPreview(text);
  },

  updateBreakdownPreview(text) {
    const trimmed = (text || '').trim();
    this.setData({expanded:false, showIfThen:false, previewSteps:[], previewCategory:'', ifCondition:'', thenAction:''});
    if (!trimmed) {
      this.setData({
        expanded: false, previewCategory: '',
        previewSteps: [],
        ifCondition: '',
        thenAction: ''
      });
      return;
    }

    breakdown.breakDownWithAI(trimmed).then((result) => {
      if ((this.data.taskTitle || '').trim() !== trimmed) return;
      this.setData({
        previewCategory: result.category,
        previewSteps: result.steps,
        ifCondition: this.data.ifCondition || result.suggestedIfThen.condition,
        thenAction: this.data.thenAction || result.suggestedIfThen.action
      });
    });
  },

  toggleSteps() { this.setData({ expanded: !this.data.expanded }); },

  toggleIfThen() {
    this.setData({ showIfThen: !this.data.showIfThen });
  },

  onInputCondition(e) {
    this.setData({ ifCondition: e.detail.value || '' });
  },

  onInputAction(e) {
    this.setData({ thenAction: e.detail.value || '' });
  },

  onStartFiveMinutes() {
    const title = (this.data.taskTitle || '').trim();
    if (!title) {
      wx.showToast({ title: '先写下这件事', icon: 'none' });
      return;
    }

    const result = breakdown.breakDownByTemplate(title);
    const steps = this.data.previewSteps.length > 0 ? this.data.previewSteps : result.steps;
    const task = storage.createTask({
      title,
      category: this.data.previewCategory || result.category,
      steps,
      ifThen: {
        condition: this.data.ifCondition || result.suggestedIfThen.condition,
        action: this.data.thenAction || result.suggestedIfThen.action
      }
    });

    app.setActiveTaskId(task.id);

    this.setData({
      taskTitle: '',
      expanded: false, previewCategory: '',
      previewSteps: [],
      showIfThen: false,
      ifCondition: '',
      thenAction: ''
    });

    wx.navigateTo({
      url: '/pages/timer/timer'
    });
  },

  onSaveToList() {
    const title = (this.data.taskTitle || '').trim();
    if (!title) return;

    const result = breakdown.breakDownByTemplate(title);
    storage.createTask({
      title,
      category: this.data.previewCategory || result.category,
      steps: this.data.previewSteps.length > 0 ? this.data.previewSteps : result.steps,
      ifThen: {
        condition: this.data.ifCondition || result.suggestedIfThen.condition,
        action: this.data.thenAction || result.suggestedIfThen.action
      }
    });

    this.setData({
      taskTitle: '',
      expanded: false, previewCategory: '',
      previewSteps: [],
      showIfThen: false,
      ifCondition: '',
      thenAction: ''
    });

    wx.showToast({ title: '已存清单', icon: 'none' });
    this.refreshHomeState();
  },

  onResumeStartedTask() {
    const task = this.data.latestStartedTask;
    if (!task) return;
    app.setActiveTaskId(task.id);
    wx.navigateTo({
      url: '/pages/timer/timer'
    });
  }
});
