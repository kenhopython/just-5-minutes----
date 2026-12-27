const storage = require('./storage');
const breakdown = require('./breakdown');

// 从场地页或月历开始同一主题时，延用未完成的计时任务。
module.exports = function startStudy(title, category) {
  let task = storage.getTasks().find(t => t.title === title && t.status !== 'done');
  if (!task) {
    const result = breakdown.breakDownByTemplate(title);
    task = storage.createTask({
      title, category: category || result.category, steps: result.steps, ifThen: result.suggestedIfThen
    });
  }
  getApp().setActiveTaskId(task.id);
  wx.navigateTo({ url: '/pages/timer/timer' });
};
