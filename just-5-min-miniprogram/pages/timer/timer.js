const storage = require('../../utils/storage');

const app = getApp();

const TARGET_SECONDS = 300;

const WHISPERS = [
  '你已经在路上了。',
  '先试一小步。',
  '动起来就是成果。',
  '只管这 5 分钟。',
  '慢一点也没关系。'
];

Page({
  data: {
    currentTask: null,
    firstStepText: '',
    isRunning: false,
    hasCountedStart: false,
    elapsedSeconds: 0,
    formattedTime: '00:00',
    progressDeg: 0,
    reachedFiveMin: false,
    whisperText: '先待满这 5 分钟。',
    whisperIndex: 0,
    showWrapUpModal: false,
    blockerList: storage.BLOCKER_LIST,
    selectedBlocker: '',
    empathyReply: '',
    markAsDone: false,
    futureNote: '',
    elapsedMinutesDisplay: 1
  },

  timerHandle: null,

  onShow() {
    if (!this.data.currentTask) {
      this.syncActiveTask();
      this.onStartTimer();
    } else if (this.data.isRunning) {
      this.tick();
      this.startInterval();
    }
  },

  onHide() { this.clearTimer(); },

  onUnload() {
    this.clearTimer();
    if (!this.saved && this.data.hasCountedStart && this.data.currentTask) {
      wx.setStorageSync('just5_resume_'+this.data.currentTask.id, this.elapsed());
    }
  },

  syncActiveTask() {
    const activeId = app.getActiveTaskId();
    let task = activeId ? storage.getTaskById(activeId) : null;

    if (!task) {
      const tasks = storage.getTasks();
      task = tasks.find((t) => t.status === 'started') || tasks.find((t) => t.status === 'todo') || null;
      if (task) {
        app.setActiveTaskId(task.id);
      }
    }

    const prevId = this.data.currentTask ? this.data.currentTask.id : '';
    const nextId = task ? task.id : '';

    if (prevId !== nextId && !this.data.isRunning) {
      this.resetTimerState();
    }

    let firstStepText = '';
    if (task && Array.isArray(task.steps) && task.steps.length > 0) {
      const undone = task.steps.find((s) => !s.done);
      firstStepText = undone ? undone.text : '';
    } else if (task && task.ifThen && task.ifThen.action) {
      const { condition, action } = task.ifThen;
      firstStepText = (condition ? '如果' + condition + '，就先' : '') + action;
    }

    this.setData({
      currentTask: task,
      firstStepText
    });
  },

  clearTimer() {
    if (this.timerHandle) {
      clearInterval(this.timerHandle);
      this.timerHandle = null;
    }
  },

  resetTimerState() {
    this.clearTimer();
    this.setData({
      isRunning: false,
      hasCountedStart: false,
      elapsedSeconds: 0,
      formattedTime: '00:00',
      progressDeg: 0,
      reachedFiveMin: false,
      whisperText: '先待满这 5 分钟。'
    });
  },

  formatSeconds(sec) {
    const m = String(Math.floor(sec / 60)).padStart(2, '0');
    const s = String(sec % 60).padStart(2, '0');
    return `${m}:${s}`;
  },

  elapsed() {
    return (this.baseSeconds || 0) + (this.data.isRunning ? Math.max(0, Math.floor((Date.now() - this.since) / 1000)) : 0);
  },

  tick() {
    const next = this.elapsed();
    const reached = next >= TARGET_SECONDS;
    const patch = {
      elapsedSeconds: next, formattedTime: this.formatSeconds(next),
      progressDeg: Math.min(360, next * 360 / TARGET_SECONDS),
      reachedFiveMin: reached
    };
    if (reached && !this.data.reachedFiveMin) {
      wx.vibrateShort({type:'light'});
      patch.whisperText = '满 5 分钟了，可以继续。';
    }
    this.setData(patch);
  },

  startInterval() {
    this.clearTimer();
    this.timerHandle = setInterval(() => this.tick(), 1000);
  },

  onStartTimer() {
    const task = this.data.currentTask;
    const previous = task ? wx.getStorageSync('just5_resume_'+task.id) : '';
    this.baseSeconds = typeof previous === 'number' ? previous : 0;
    this.since = Date.now();
    if (!this.data.hasCountedStart && typeof previous !== 'number') {
      storage.markTaskStarted(task ? task.id : '');
      if (task) {
        const refreshed = storage.getTaskById(task.id);
        this.setData({ currentTask: refreshed });
      }
    }

    this.setData({
      isRunning: true,
      hasCountedStart: true,
      whisperText: this.baseSeconds ? '欢迎回来。' : '已经开始啦。', reachedFiveMin: this.baseSeconds >= TARGET_SECONDS
    });
    this.tick();
    this.startInterval();
  },

  onPauseTimer() {
    this.tick();
    this.baseSeconds = this.data.elapsedSeconds;
    this.clearTimer();
    this.setData({
      isRunning: false,
      whisperText: '歇一口气，随时回来。'
    });
  },

  onResumeTimer() {
    this.since = Date.now();
    this.setData({
      isRunning: true,
      whisperText: '欢迎回来。'
    });
    this.startInterval();
  },

  onStillHere() {
    wx.vibrateShort({ type: 'light' });
    const nextIdx = (this.data.whisperIndex + 1) % WHISPERS.length;
    this.setData({
      whisperIndex: nextIdx,
      whisperText: WHISPERS[nextIdx]
    });
  },

  onOpenWrapUp() {
    this.wasRunning = this.data.isRunning;
    if (this.wasRunning) this.onPauseTimer();
    this.clearTimer();
    const mins = Math.max(1, Math.round(this.data.elapsedSeconds / 60));
    this.setData({
      isRunning: false,
      showWrapUpModal: true,
      selectedBlocker: '',
      empathyReply: '',
      markAsDone: false,
      futureNote: '',
      elapsedMinutesDisplay: mins
    });
  },

  onCancelWrapUp() {
    this.setData({ showWrapUpModal: false });
    if (this.wasRunning) this.onResumeTimer();
  },

  onSelectBlocker(e) {
    const key = e.currentTarget.dataset.key;
    let reply = '';
    if (key === 'smooth') {
      reply = '熬过开头，其实没那么可怕。';
    } else if (storage.BLOCKER_META[key]) {
      reply = storage.BLOCKER_META[key].response;
    }
    this.setData({
      selectedBlocker: key,
      empathyReply: reply
    });
  },

  onStepTap(e) {
    const task = storage.toggleTaskStep(this.data.currentTask.id, Number(e.currentTarget.dataset.index));
    if (!task) return;
    const next = task.steps.find(step => !step.done);
    this.setData({ currentTask: task, firstStepText: next ? next.text : '' });
  },

  onToggleMarkDone(e) {
    const done = e.currentTarget.dataset.done === '1';
    this.setData({ markAsDone: done });
  },

  onInputFutureNote(e) {
    this.setData({ futureNote: e.detail.value || '' });
  },

  onConfirmWrapUp() {
    if(this.saved) return;
    const { currentTask, elapsedSeconds, selectedBlocker, markAsDone, futureNote } = this.data;
    const blockerKey = selectedBlocker && selectedBlocker !== 'smooth' ? selectedBlocker : '';

    storage.recordSessionWrapUp({
      taskId: currentTask ? currentTask.id : '',
      taskTitle: currentTask ? currentTask.title : '自由 5 分钟',
      elapsedSeconds,
      blockerKey,
      markDone: markAsDone,
      futureNote
    });

    this.saved = true;
    if (currentTask) wx.removeStorageSync('just5_resume_'+currentTask.id);
    wx.switchTab({
      url: blockerKey ? '/pages/me/me' : '/pages/tasks/tasks',
      success: () => wx.showToast({title:markAsDone?'已完成':'已记下这次开始',icon:'none'})
    });
  }
});
