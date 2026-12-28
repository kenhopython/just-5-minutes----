const firebase = require('./firebase');
const meta = require('./meta');
const { normalize, defaults, id, palette } = require('./schema');
const keys = Object.keys(defaults());
const key = node => 'just5_' + node;
const pendingKey = 'just5_pending_nodes';
const get = node => wx.getStorageSync(key(node));
const getTasks = () => get('tasks') || [];
const getSchedules = () => get('schedules') || [];
const getTags = () => get('tags') || [];
const getContacts = () => get('contacts') || [];
const getPlaces = () => get('places') || [];
const getSettings = () => get('settings');
const getProfile = () => get('profile');
const getTaskById = taskId => getTasks().find(t => t.id === taskId);
const getScheduleById = scheduleId => getSchedules().find(s => s.id === scheduleId);
let revision = 0;
let syncing;
const queue = {};

// Realtime Database 会移除空数组。空集合单独标记，清空后不会恢复旧标签。
function encode(value) {
  return Array.isArray(value) && !value.length ? { emptyList: true } : value;
}

function push(node) {
  if (!firebase.isEnabled()) return Promise.resolve(false);
  const send = async () => {
    const token = (wx.getStorageSync(pendingKey) || {})[node];
    if (!token) return true;
    const result = await firebase.pushNode(node, encode(get(node)));
    if (result.synced) {
      const pending = wx.getStorageSync(pendingKey) || {};
      if (pending[node] === token) {
        delete pending[node];
        wx.setStorageSync(pendingKey, pending);
      }
    }
    return result.synced;
  };
  queue[node] = (queue[node] || Promise.resolve()).then(send).catch(() => false);
  return queue[node];
}

function save(changes) {
  const names = Object.keys(changes);
  if (!names.length) return;
  const pending = wx.getStorageSync(pendingKey) || {};
  for (const node of names) {
    wx.setStorageSync(key(node), changes[node]);
    pending[node] = id('write');
  }
  revision++;
  wx.setStorageSync(pendingKey, pending);
  names.forEach(push);
}

function snapshot() {
  const result = {};
  keys.forEach(node => {
    const value = get(node);
    if (value && typeof value === 'object') result[node] = value;
  });
  return result;
}

function initStorage() {
  const old = snapshot();
  if (old.settings && old.settings.schemaVersion === 2 && keys.every(k => old[k])) return;
  const migrated = normalize(old);
  // 最后写版本号，若中断可重跑。初装不将空数据发到云端。
  for (const k of keys.filter(k => k !== 'settings').concat('settings')) {
    wx.setStorageSync(key(k), migrated[k]);
  }
}

async function sync() {
  const start = revision;
  // 拉取期间可能恰好完成上一次上传，仍应保留请求开始时的本机修改。
  const uploading = wx.getStorageSync(pendingKey) || {};
  const remote = await firebase.pullAll();
  if (!remote || revision !== start) return false;
  const pending = wx.getStorageSync(pendingKey) || {};
  const local = snapshot();
  const merged = { ...local };
  for (const k of keys) {
    if (uploading[k] || pending[k] || !remote[k]) continue;
    const incoming = remote[k].emptyList === true ? [] : remote[k];
    if (typeof incoming === 'object' && Array.isArray(incoming) === Array.isArray(local[k])) {
      merged[k] = incoming;
    }
  }
  const normalized = normalize(merged);
  const resend = {};
  for (const k of keys) {
    if (pending[k] || !remote[k] || JSON.stringify(normalized[k]) !== JSON.stringify(merged[k])) {
      resend[k] = normalized[k];
    } else wx.setStorageSync(key(k), normalized[k]);
  }
  save(resend);
  const results = await Promise.all(Object.keys(resend).map(k => queue[k]));
  return results.every(Boolean) && !Object.keys(wx.getStorageSync(pendingKey) || {}).length;
}

function syncFromFirebase() {
  if (!firebase.isEnabled()) return Promise.resolve(false);
  if (!syncing) syncing = sync().catch(() => false).then(ok => { syncing = null; return ok; });
  return syncing;
}

function getStats() {
  const stats = get('stats') || meta.defaultStats();
  if (stats.todayDate !== meta.getTodayStr()) {
    stats.todayDate = meta.getTodayStr();
    stats.todayStartCount = 0;
    stats.todayFocusMinutes = 0;
  }
  return stats;
}

function updateSettings(patch) {
  save({ settings: { ...getSettings(), ...patch } });
}

function saveCollection(node, list) {
  if (!['tags','contacts'].includes(node)) throw new Error('未知集合');
  const field = node === 'tags' ? 'tagIds' : 'contactIds';
  const keep = new Set(list.map(t => t.id));
  const changes = { [node]: list };
  for (const k of ['tasks','schedules']) {
    const rows = get(k);
    let changed = false;
    rows.forEach(item => {
      const ids = item[field].filter(value => keep.has(value));
      if (ids.length !== item[field].length) { item[field] = ids; changed = true; }
    });
    if (changed) changes[k] = rows;
  }
  save(changes);
}

function studyTag() {
  const tags = getTags();
  const old = tags.find(t => t.name === '自修') || tags.find(t => t.id === 'study');
  if (old) return old.id;
  const tag = { id: 'study', name: '自修', color: palette[5] };
  save({ tags: tags.concat(tag) });
  return tag.id;
}

// 关联为可选一对一。改绑、解绑、删除时同时整理两端，不联动完成状态。
function writeEntry(kind, draft, removing = false) {
  const task = kind === 'tasks';
  const other = task ? 'schedules' : 'tasks';
  const link = task ? 'linkedScheduleId' : 'linkedTaskId';
  const back = task ? 'linkedTaskId' : 'linkedScheduleId';
  const rows = get(kind);
  const related = get(other);
  const index = rows.findIndex(t => t.id === draft.id);
  if (draft.id && index < 0) return null;
  const previous = rows[index];
  const item = {
    id: id(task ? 't' : 's'), createdAt: Date.now(), tagIds: [], contactIds: [],
    ...(task ? { steps: [], status: 'todo', focusMinutes: 0 } : { urgency: 'medium', done: false }),
    ...previous, ...draft, schemaVersion: 2
  };
  if (!item.id) item.id = id(task ? 't' : 's');
  item.title = item.title.trim();
  item.tagIds = getTags().filter(t => item.tagIds.includes(t.id)).map(t => t.id);
  item.contactIds = getContacts().filter(c => item.contactIds.includes(c.id)).map(c => c.id);
  const next = removing ? null : related.find(r => r.id === item[link]);
  let linkChanged = false;
  for (const row of related) {
    if (row[back] === item.id && row !== next) { row[back] = ''; linkChanged = true; }
  }
  item[link] = next ? next.id : '';
  if (next && next[back] !== item.id) {
    const prior = rows.find(r => r.id === next[back]);
    if (prior) prior[link] = '';
    next[back] = item.id;
    linkChanged = true;
  }
  if (removing) rows.splice(index,1);
  else if (index < 0) rows.unshift(item);
  else rows[index] = item;
  const changes = { [kind]: rows };
  if (linkChanged) changes[other] = related;
  if (task) {
    const done = !removing && item.status === 'done';
    const wasDone = !!previous && previous.status === 'done';
    if (done !== wasDone) {
      item.completedAt = done ? Date.now() : null;
      const stats = getStats();
      stats.completedCount = Math.max(0, stats.completedCount + (done ? 1 : -1));
      changes.stats = stats;
    }
    if (done || removing) wx.removeStorageSync('just5_resume_' + item.id);
  }
  save(changes);
  return item;
}

function toggleEntry(kind, itemId) {
  const item = get(kind).find(t => t.id === itemId);
  if (!item) return null;
  const patch = kind === 'tasks'
    ? { status: item.status !== 'done' ? 'done' : (item.startedAt ? 'started' : 'todo') }
    : { done: !item.done };
  return writeEntry(kind, { id: itemId, ...patch });
}

function canResume(taskId) {
  return typeof wx.getStorageSync('just5_resume_'+taskId)==='number';
}

function markTaskStarted(taskId) {
  const task = getTaskById(taskId);
  if (!task) return;
  // 从测验提醒再次练习时保留已完成的事项和原有的完成时间。
  if (task.status !== 'done') {
    writeEntry('tasks', { id: taskId, status: 'started', startedAt: task.startedAt || Date.now() });
  }
  const stats = getStats();
  stats.todayStartCount++;
  stats.totalStartCount++;
  save({ stats });
}

function toggleTaskStep(taskId, index) {
  const task = getTaskById(taskId);
  if (!task || !task.steps[index]) return null;
  task.steps[index].done = !task.steps[index].done;
  return writeEntry('tasks', task);
}

function recordSessionWrapUp({ taskId, taskTitle, elapsedSeconds, blockerKey, markDone, futureNote }) {
  const minutes = Math.max(1, Math.round(elapsedSeconds / 60));
  const task = getTaskById(taskId);
  const now = Date.now();
  if (task) {
    task.focusMinutes = (task.focusMinutes || 0) + minutes;
    if (markDone) task.status = 'done';
    if (blockerKey) task.blocker = blockerKey;
    if (futureNote.trim()) task.futureNote = futureNote.trim();
    writeEntry('tasks', task);
  }
  const stats = getStats();
  stats.focusMinutes += minutes;
  stats.todayFocusMinutes += minutes;
  const profile = getProfile();
  const log = { id: id('log'), taskTitle, minutes, createdAt: now, timeText: meta.formatTimeShort(now) };
  if (blockerKey && meta.BLOCKER_META[blockerKey]) {
    profile.blockers[blockerKey]++;
    profile.logs.unshift({ ...log, blockerKey, blockerLabel: meta.BLOCKER_META[blockerKey].label });
    profile.logs = profile.logs.slice(0,30);
  }
  if (futureNote.trim()) {
    profile.futureNotes.unshift({ ...log, content: futureNote.trim() });
    profile.futureNotes = profile.futureNotes.slice(0,20);
  }
  save({ stats, profile });
}

function replaceData(demo) {
  for (const t of getTasks()) wx.removeStorageSync('just5_resume_' + t.id);
  const data = defaults();
  if (demo) require('./demo')(data);
  save(normalize(data));
}

module.exports = {
  ...meta, initStorage, syncFromFirebase, getTasks, getSchedules, getTags, getContacts, getSettings, getProfile,
  getPlaces, getStats, getTaskById, getScheduleById, updateSettings, saveCollection, studyTag, writeEntry,
  toggleEntry, markTaskStarted, toggleTaskStep, recordSessionWrapUp, replaceData, canResume
};
