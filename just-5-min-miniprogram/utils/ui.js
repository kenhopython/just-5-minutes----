const store = require('./storage');
const paths = { tasks: '/pages/tasks/tasks', schedules: '/pages/schedule/schedule' };
const editors = { tasks: 'task-edit', schedules: 'schedule-edit' };
function query(values) {
  return Object.keys(values).filter(k => values[k] !== undefined && values[k] !== '')
    .map(k => k + '=' + encodeURIComponent(values[k])).join('&');
}
function decode(value) {
  try { return decodeURIComponent(value || ''); } catch (e) { return value || ''; }
}
function editPath(kind, params) {
  const page = editors[kind];
  const args = query(params);
  return '/pages/' + page + '/' + page + (args ? '?' + args : '');
}
function edit(kind, params = {}) { wx.navigateTo({ url: editPath(kind, params) }); }
function toast(title) { wx.showToast({ title, icon: 'none' }); }
function tab(kind, pending, complete) {
  const app = getApp();
  if (pending) app.globalData.pendingItem = { kind, ...pending };
  const stack = getCurrentPages();
  const parent = stack[stack.length - 2];
  if (parent && '/'+parent.route === paths[kind]) {
    wx.navigateBack({ delta:1, complete });
  } else wx.switchTab({ url: paths[kind], complete });
}
function start(taskId,complete) {
  getApp().setActiveTaskId(taskId);
  wx.navigateTo({ url: '/pages/timer/timer',complete });
}
function confirm(title, content, confirmText, action) {
  wx.showModal({ title, content, confirmText, confirmColor: '#A4493C',
    success: result => { if (result.confirm) action(); } });
}
function toggle(list, key) { return list.includes(key) ? list.filter(x => x !== key) : list.concat(key); }
function displayDate(date) {
  const [,m,d] = date.split('-');
  return Number(m) + '月' + Number(d) + '日';
}
function decorate(item, kind, tags, people) {
  const task = kind === 'tasks';
  const date = item.date || store.formatDateYMD(new Date(item.createdAt));
  const urgency = store.URGENCY_LEVELS.find(u => u.key === item.urgency);
  const contacts = people.filter(c => item.contactIds.includes(c.id))
    .map(c => ({ ...c, initial: c.name.slice(0,1) }));
  const labels = tags.filter(t => item.tagIds.includes(t.id));
  const text = task ? { started:'已开始', todo:'待开始', done:'已完成' }[item.status]
    : (item.time ? item.time + (item.endTime ? '–' + item.endTime : '') : '全天');
  const total = task && item.steps ? item.steps.length : 0;
  const count = total ? item.steps.filter(step=>step.done).length : 0;
  return { ...item, kind, date, uid: kind + item.id, labels, contacts, text,
    progress:total ? { count,total,percent:Math.round(count*100/total) } : null,
    resumable:task && item.status==='started' && store.canResume(item.id),
    dateLabel: displayDate(date), color: labels.length ? labels[0].color : '#756B60',
    finished: task ? item.status === 'done' : item.done,
    urgencyText: urgency ? urgency.label : '', urgencyColor: urgency ? urgency.color : '' };
}
module.exports = { editPath, edit, start, tab, toast, toggle, confirm, decode, displayDate, decorate };
