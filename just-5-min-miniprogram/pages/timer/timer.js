const storage = require('../../utils/storage');

const app = getApp();

const TARGET_SECONDS = 300;

const WHISPERS = [
  '你已经在路上了。',
  '允许先做个烂的。',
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
    this.syncActiveTask();
  },

  onUnload() {
    this.clearTimer();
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
      const undone = task.steps.find((s) => !s.done) || task.steps[0];
      firstStepText = undone ? undone.text : '';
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

  startInterval() {
    this.clearTimer();
    this.timerHandle = setInterval(() => {
      const next = this.data.elapsedSeconds + 1;
      const reachedFiveMin = next >= TARGET_SECONDS;
      const ratio = Math.min(1, next / TARGET_SECONDS);
      const progressDeg = Math.round(ratio * 360);

      const patch = {
        elapsedSeconds: next,
        formattedTime: this.formatSeconds(next),
        progressDeg,
        reachedFiveMin
      };

      if (next === TARGET_SECONDS) {
        wx.vibrateShort({ type: 'medium' });
        patch.whisperText = '5 分钟到啦，想继续就顺势做下去。';
      }

      this.setData(patch);
    }, 1000);
  },

  onStartTimer() {
    const task = this.data.currentTask;
    if (!this.data.hasCountedStart) {
      storage.markTaskStarted(task ? task.id : '');
      if (task) {
        const refreshed = storage.getTaskById(task.id);
        this.setData({ currentTask: refreshed });
      }
    }

    this.setData({
      isRunning: true,
      hasCountedStart: true,
      whisperText: '已经开始啦。'
    });
    this.startInterval();
  },

  onPauseTimer() {
    this.clearTimer();
    this.setData({
      isRunning: false,
      whisperText: '歇一口气，随时回来。'
    });
  },

  onResumeTimer() {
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

  onToggleMarkDone(e) {
    const done = e.currentTarget.dataset.done === '1';
    this.setData({ markAsDone: done });
  },

  onInputFutureNote(e) {
    this.setData({ futureNote: e.detail.value || '' });
  },

  onConfirmWrapUp() {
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

    this.setData({ showWrapUpModal: false });
    this.resetTimerState();

    wx.showToast({
      title: markAsDone ? '已完成' : '已归档',
      icon: 'none'
    });

    if (blockerKey) {
      setTimeout(() => {
        wx.switchTab({
          url: '/pages/profile/profile'
        });
      }, 500);
    } else {
      this.syncActiveTask();
    }
  }
});
