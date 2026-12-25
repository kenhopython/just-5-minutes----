const storage = require('../../utils/storage');
const firebase = require('../../utils/firebase');

Page({
  data: {
    stats: {
      todayStartCount: 0,
      totalStartCount: 0,
      completedCount: 0,
      focusMinutes: 0
    },
    totalBlockers: 0,
    blockerStats: [],
    adviceText: '每次 5 分钟收工记一下卡点，这里会慢慢懂你。',
    scheduleAnalytics: {
      total: 0,
      tagStats: [],
      urgencyCounts: { high: 0, medium: 0, low: 0 }
    },
    futureNotes: [],
    firebaseEnabled: false
  },

  toggleMore(){this.setData({more:!this.data.more});},
  onShow() {
    this.loadProfile();
  },

  loadProfile() {
    const stats = storage.getStats();
    const profile = storage.getProfile();
    const blockers = profile.blockers || {};
    const scheduleAnalytics = storage.getScheduleAnalytics();

    let total = 0;
    let topKey = '';
    let topCount = 0;

    storage.BLOCKER_LIST.forEach((meta) => {
      const c = blockers[meta.key] || 0;
      total += c;
      if (c > topCount) {
        topCount = c;
        topKey = meta.key;
      }
    });

    const blockerStats = storage.BLOCKER_LIST.map((meta) => {
      const count = blockers[meta.key] || 0;
      const percent = total > 0 ? Math.round((count / total) * 100) : 0;
      return {
        key: meta.key,
        label: meta.label,
        color: meta.color,
        count,
        percent
      };
    });

    let adviceText = '每次 5 分钟收工记一下卡点，这里会慢慢懂你。';
    if (topKey && storage.BLOCKER_META[topKey]) {
      adviceText = storage.BLOCKER_META[topKey].advice;
    }

    this.setData({
      stats,
      totalBlockers: total,
      blockerStats,
      adviceText,
      scheduleAnalytics,
      futureNotes: (profile.futureNotes || []).slice(0, 5),
      firebaseEnabled: firebase.isEnabled()
    });
  },

  onManualSync() {
    storage.syncFromFirebase().then((ok) => {
      this.loadProfile();
      wx.showToast({
        title: ok ? '已同步' : '同步失败',
        icon: 'none'
      });
    });
  },

  onLoadDemoData() {
    storage.seedDemoData();
    this.loadProfile();
    wx.showToast({ title: '已载入演示数据', icon: 'none' });
  },

  onClearData() {
    wx.showModal({
      title: '清空记录？',
      content: '将清空日程、任务与画像记录。',
      confirmText: '清空',
      confirmColor: '#4E7A65',
      success: (res) => {
        if (res.confirm) {
          storage.getTasks().forEach(task=>wx.removeStorageSync('just5_resume_'+task.id));
          storage.clearAllData();
          this.loadProfile();
          wx.showToast({ title: '已清空', icon: 'none' });
        }
      }
    });
  }
});
