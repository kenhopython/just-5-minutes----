const storage = require('./utils/storage');

App({
  globalData: { launchShown: false, taskId: '', pendingItem: null },
  onLaunch() {
    storage.initStorage();
    storage.syncFromFirebase().then(changed => {
      if (!changed) return;
      const stack = getCurrentPages();
      const page = stack[stack.length - 1];
      if (page && page.refreshFromStorage) page.refreshFromStorage();
    });
  },
  setActiveTaskId(taskId) { this.globalData.taskId = taskId; },
  getActiveTaskId() { return this.globalData.taskId; }
});
