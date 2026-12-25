const storage = require('./utils/storage');

App({
  globalData: {
    activeTaskId: ''
  },

  onLaunch() {
    storage.initStorage();
    // 若已配置 Firebase，启动时自动从云端拉取同步
    storage.syncFromFirebase();
  },

  setActiveTaskId(taskId) {
    this.globalData.activeTaskId = taskId || '';
    try {
      wx.setStorageSync('just5_active_task_id', this.globalData.activeTaskId);
    } catch (e) {
      // 忽略存储异常
    }
  },

  getActiveTaskId() {
    if (this.globalData.activeTaskId) {
      return this.globalData.activeTaskId;
    }
    try {
      const saved = wx.getStorageSync('just5_active_task_id') || '';
      this.globalData.activeTaskId = saved;
      return saved;
    } catch (e) {
      return '';
    }
  }
});
