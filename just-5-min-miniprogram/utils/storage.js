/**
 * 本地优先 + Firebase 云端同步数据层
 * 数据集合：
 * - schedules: 月度日程（日期 YYYY-MM-DD、标题、标签、紧急度 high/medium/low、完成态）
 * - tasks:     三态任务清单（待开始/已开始/已完成、小步、if-then、卡点）
 * - stats:     今日启动次数、累计启动、完成数、专注分钟
 * - profile:   四类卡点计数、归档记录、未来留言
 */

const firebase = require('./firebase');

const KEYS = {
  SCHEDULES: 'just5_schedules',
  TASKS: 'just5_tasks',
  STATS: 'just5_stats',
  PROFILE: 'just5_profile'
};

/**
 * 日程标签体系（颜色柔和区分，便于月历直观看清 & 软件统计分析）
 */
const SCHEDULE_TAGS = [
  { key: 'exam', label: '测验', bg: '#FADBD8', color: '#A93226', dot: '#D96B66' },
  { key: 'homework', label: '作业', bg: '#FCEBD2', color: '#B06518', dot: '#D98A36' },
  { key: 'review', label: '复习', bg: '#DCEAF7', color: '#2F6690', dot: '#5B8EC9' },
  { key: 'contest', label: '比赛', bg: '#EADCF8', color: '#6C3FA0', dot: '#9A6ED4' },
  { key: 'daily', label: '日常', bg: '#DCF0E5', color: '#356E53', dot: '#5A8A73' }
];

const SCHEDULE_TAG_MAP = {};
SCHEDULE_TAGS.forEach((t) => {
  SCHEDULE_TAG_MAP[t.key] = t;
});

/**
 * 紧急程度（简短一字，避免界面压迫感）
 */
const URGENCY_LEVELS = [
  { key: 'high', label: '急', color: '#C85A53', bg: '#FDECEC' },
  { key: 'medium', label: '中', color: '#C47A2C', bg: '#FFF4E2' },
  { key: 'low', label: '缓', color: '#5A8A73', bg: '#EBF4EF' }
];

const URGENCY_MAP = {};
URGENCY_LEVELS.forEach((u) => {
  URGENCY_MAP[u.key] = u;
});

const URGENCY_WEIGHT = { high: 3, medium: 2, low: 1 };

/**
 * 四类核心卡点（文案精炼、温和不羞辱）
 */
const BLOCKER_META = {
  no_clue: {
    key: 'no_clue',
    label: '不知怎么下手',
    color: '#5A8A73',
    response: '不是你不行，只是第一步还不够小。',
    advice: '常卡在「不知怎么下手」：别想整件事，只把“打开第一页”当成唯一目标。'
  },
  too_hard: {
    key: 'too_hard',
    label: '太难了',
    color: '#C47A2C',
    response: '这次没做成很正常，你还来了一趟。',
    advice: '常卡在「太难了」：先做最简单的 10% 热身，允许暂时搞不懂。'
  },
  too_boring: {
    key: 'too_boring',
    label: '太无聊',
    color: '#6E7FA3',
    response: '你已经陪大脑熬过最枯燥的开头了。',
    advice: '常卡在「太无聊」：配上白噪音，承诺做满 5 分钟就理直气壮休息。'
  },
  perfectionism: {
    key: 'perfectionism',
    label: '怕做不好',
    color: '#B86B6B',
    response: '允许先做个烂的，动起来就赢了。',
    advice: '常卡在「怕做不好」：这 5 分钟的目标就是“专门写一版很烂的草稿”。'
  }
};

const BLOCKER_LIST = [
  BLOCKER_META.no_clue,
  BLOCKER_META.too_hard,
  BLOCKER_META.too_boring,
  BLOCKER_META.perfectionism
];

function formatDateYMD(dateObj) {
  const d = dateObj || new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function getTodayStr() {
  return formatDateYMD(new Date());
}

function addDaysYMD(baseDate, offsetDays) {
  const d = new Date(baseDate.getFullYear(), baseDate.getMonth(), baseDate.getDate() + offsetDays);
  return formatDateYMD(d);
}

function diffDaysFromToday(dateStr) {
  if (!dateStr) return 999;
  const parts = dateStr.split('-').map(Number);
  if (parts.length !== 3) return 999;
  const now = new Date();
  const todayMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const targetMidnight = new Date(parts[0], parts[1] - 1, parts[2]).getTime();
  return Math.round((targetMidnight - todayMidnight) / (24 * 3600 * 1000));
}

function formatTimeShort(ts) {
  if (!ts) return '';
  const d = new Date(ts);
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${mm}-${dd} ${hh}:${min}`;
}

function defaultStats() {
  return {
    todayDate: getTodayStr(),
    todayStartCount: 0,
    totalStartCount: 0,
    completedCount: 0,
    focusMinutes: 0
  };
}

function defaultProfile() {
  return {
    blockers: {
      no_clue: 0,
      too_hard: 0,
      too_boring: 0,
      perfectionism: 0
    },
    logs: [],
    futureNotes: []
  };
}

function initStorage() {
  if (!Array.isArray(getSchedules())) {
    wx.setStorageSync(KEYS.SCHEDULES, []);
  }
  if (!Array.isArray(getTasks())) {
    wx.setStorageSync(KEYS.TASKS, []);
  }
  saveStats(getStats(), false);
  saveProfile(getProfile(), false);
}

/**
 * 从 Firebase 拉取并合并云端数据（启动或手动刷新时调用）
 */
function syncFromFirebase() {
  if (!firebase.isEnabled()) {
    return Promise.resolve(false);
  }
  return firebase.pullAll().then((remote) => {
    if (!remote) return false;
    if (Array.isArray(remote.schedules)) {
      wx.setStorageSync(KEYS.SCHEDULES, remote.schedules);
    }
    if (Array.isArray(remote.tasks)) {
      wx.setStorageSync(KEYS.TASKS, remote.tasks);
    }
    if (remote.stats && typeof remote.stats === 'object') {
      wx.setStorageSync(KEYS.STATS, remote.stats);
    }
    if (remote.profile && typeof remote.profile === 'object') {
      wx.setStorageSync(KEYS.PROFILE, remote.profile);
    }
    return true;
  });
}

// ==================== 日程模块 ====================

function getSchedules() {
  try {
    const list = wx.getStorageSync(KEYS.SCHEDULES);
    return Array.isArray(list) ? list : [];
  } catch (e) {
    return [];
  }
}

function saveSchedules(list, syncRemote = true) {
  const safe = Array.isArray(list) ? list : [];
  wx.setStorageSync(KEYS.SCHEDULES, safe);
  if (syncRemote) {
    firebase.pushNode('schedules', safe);
  }
}

function getTagMeta(tagKey, customLabel) {
  if (SCHEDULE_TAG_MAP[tagKey]) {
    return SCHEDULE_TAG_MAP[tagKey];
  }
  return {
    key: tagKey || 'custom',
    label: customLabel || tagKey || '其他',
    bg: '#EFECE7',
    color: '#5C534A',
    dot: '#8B8278'
  };
}

function createScheduleItem({ title, date, tagKey, customTag, urgency, study }) {
  const list = getSchedules();
  const tagMeta = getTagMeta(tagKey, customTag);
  const item = {
    id: `s_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
    title: (title || '').trim(),
    date: date || getTodayStr(),
    tagKey: tagMeta.key,
    tagLabel: tagMeta.label,
    urgency: URGENCY_MAP[urgency] ? urgency : 'medium',
    done: false,
    createdAt: Date.now()
  };
  if (study) item.study = study;
  list.push(item);
  saveSchedules(list);
  return item;
}

function toggleScheduleDone(id) {
  const list = getSchedules();
  const idx = list.findIndex((i) => i.id === id);
  if (idx === -1) return null;
  list[idx].done = !list[idx].done;
  saveSchedules(list);
  return list[idx];
}

function deleteScheduleItem(id) {
  const list = getSchedules().filter((i) => i.id !== id);
  saveSchedules(list);
}

/**
 * 识别未来 3 天内即将到来的「测验」或「作业」
 * 用于在首页温和提醒「先5分钟练习」
 */
function getUpcomingExamOrHomework(withinDays = 3) {
  const keywords = ['测验', '考试', '小测', '期中', '期末', '作业', 'ddl', '提交', '报告', '论文', '实验', '大测'];
  const list = getSchedules();

  const matches = [];
  list.forEach((item) => {
    if (!item || item.done) return;
    if (item.study) return; // 自修安排不重复作为考试或作业提醒
    const diff = diffDaysFromToday(item.date);
    if (diff < 0 || diff > withinDays) return;

    const lowerTitle = (item.title || '').toLowerCase();
    const isExamOrHwTag = item.tagKey === 'exam' || item.tagKey === 'homework';
    const isKeywordHit = keywords.some((kw) => lowerTitle.indexOf(kw) !== -1);

    if (isExamOrHwTag || isKeywordHit) {
      let dayText = '今天';
      if (diff === 1) dayText = '明天';
      else if (diff === 2) dayText = '后天';
      else if (diff > 2) dayText = `${diff}天后`;

      const kindLabel =
        item.tagKey === 'exam' || /测|考/.test(item.title || '') ? '测验' : '作业';

      matches.push(
        Object.assign({}, item, {
          daysDiff: diff,
          dayText,
          kindLabel,
          urgencyLabel: (URGENCY_MAP[item.urgency] || URGENCY_MAP.medium).label
        })
      );
    }
  });

  // 排序：越近越优先，同天按紧急度排序
  matches.sort((a, b) => {
    if (a.daysDiff !== b.daysDiff) return a.daysDiff - b.daysDiff;
    return (URGENCY_WEIGHT[b.urgency] || 2) - (URGENCY_WEIGHT[a.urgency] || 2);
  });

  return matches;
}

/**
 * 日程标签与紧急度统计（用于软件分析 / 画像页）
 */
function getScheduleAnalytics() {
  const list = getSchedules();
  const tagCounts = {};
  const urgencyCounts = { high: 0, medium: 0, low: 0 };

  SCHEDULE_TAGS.forEach((t) => {
    tagCounts[t.key] = { key: t.key, label: t.label, color: t.dot, bg: t.bg, textColor: t.color, count: 0 };
  });

  list.forEach((item) => {
    if (!item) return;
    const uKey = URGENCY_MAP[item.urgency] ? item.urgency : 'medium';
    urgencyCounts[uKey] += 1;

    if (tagCounts[item.tagKey]) {
      tagCounts[item.tagKey].count += 1;
    } else {
      const k = item.tagLabel || '其他';
      if (!tagCounts[k]) {
        tagCounts[k] = { key: k, label: k, color: '#8B8278', bg: '#EFECE7', textColor: '#5C534A', count: 0 };
      }
      tagCounts[k].count += 1;
    }
  });

  const total = list.length;
  const tagStats = Object.keys(tagCounts)
    .map((k) => {
      const entry = tagCounts[k];
      return Object.assign({}, entry, {
        percent: total > 0 ? Math.round((entry.count / total) * 100) : 0
      });
    })
    .filter((entry) => entry.count > 0 || SCHEDULE_TAG_MAP[entry.key]);

  return {
    total,
    tagStats,
    urgencyCounts
  };
}

// ==================== 任务清单模块 ====================

function getTasks() {
  try {
    const list = wx.getStorageSync(KEYS.TASKS);
    return Array.isArray(list) ? list : [];
  } catch (e) {
    return [];
  }
}

function saveTasks(tasks, syncRemote = true) {
  const safe = Array.isArray(tasks) ? tasks : [];
  wx.setStorageSync(KEYS.TASKS, safe);
  if (syncRemote) {
    firebase.pushNode('tasks', safe);
  }
}

function getTaskById(id) {
  if (!id) return null;
  const tasks = getTasks();
  return tasks.find((t) => t.id === id) || null;
}

function createTask({ title, steps, ifThen, category }) {
  const tasks = getTasks();
  const cleanSteps = (steps || []).map((s) =>
    typeof s === 'string' ? { text: s, done: false } : { text: s.text || '', done: !!s.done }
  );
  const task = {
    id: `t_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
    title: (title || '').trim(),
    category: category || '微启动',
    steps: cleanSteps,
    status: 'todo',
    ifThen: {
      condition: (ifThen && ifThen.condition ? ifThen.condition : '').trim(),
      action: (ifThen && ifThen.action ? ifThen.action : '').trim()
    },
    createdAt: Date.now(),
    startedAt: null,
    completedAt: null,
    blocker: '',
    focusMinutes: 0,
    futureNote: ''
  };
  tasks.unshift(task);
  saveTasks(tasks);
  return task;
}

function updateTask(id, patch) {
  const tasks = getTasks();
  const idx = tasks.findIndex((t) => t.id === id);
  if (idx === -1) return null;
  tasks[idx] = Object.assign({}, tasks[idx], patch);
  saveTasks(tasks);
  return tasks[idx];
}

function deleteTask(id) {
  const tasks = getTasks().filter((t) => t.id !== id);
  saveTasks(tasks);
}

function markTaskStarted(id) {
  const tasks = getTasks();
  const idx = tasks.findIndex((t) => t.id === id);
  if (idx !== -1) {
    const task = tasks[idx];
    if (task.status === 'todo') {
      task.status = 'started';
    }
    if (!task.startedAt) {
      task.startedAt = Date.now();
    }
    tasks[idx] = task;
    saveTasks(tasks);
  }

  const stats = getStats();
  stats.todayStartCount += 1;
  stats.totalStartCount += 1;
  saveStats(stats);
  return stats;
}

function toggleTaskStep(taskId, stepIndex) {
  const tasks = getTasks();
  const idx = tasks.findIndex((t) => t.id === taskId);
  if (idx === -1) return null;
  const task = tasks[idx];
  if (!task.steps || !task.steps[stepIndex]) return task;
  task.steps[stepIndex].done = !task.steps[stepIndex].done;
  if (task.status === 'todo' && task.steps[stepIndex].done) {
    task.status = 'started';
    task.startedAt = task.startedAt || Date.now();
  }
  tasks[idx] = task;
  saveTasks(tasks);
  return task;
}

function recordSessionWrapUp({ taskId, taskTitle, elapsedSeconds, blockerKey, markDone, futureNote }) {
  const minutes = Math.max(1, Math.round((elapsedSeconds || 0) / 60));
  const stats = getStats();
  stats.focusMinutes += minutes;

  const tasks = getTasks();
  const idx = tasks.findIndex((t) => t.id === taskId);
  if (idx !== -1) {
    const task = tasks[idx];
    const wasDone = task.status === 'done';
    task.focusMinutes = (task.focusMinutes || 0) + minutes;
    if (blockerKey && BLOCKER_META[blockerKey]) {
      task.blocker = blockerKey;
    }
    if (futureNote && futureNote.trim()) {
      task.futureNote = futureNote.trim();
    }
    if (markDone) {
      task.status = 'done';
      task.completedAt = Date.now();
      if (!wasDone) {
        stats.completedCount += 1;
      }
    } else if (task.status === 'todo') {
      task.status = 'started';
      task.startedAt = task.startedAt || Date.now();
    }
    tasks[idx] = task;
    saveTasks(tasks);
  } else if (markDone) {
    stats.completedCount += 1;
  }

  saveStats(stats);

  const profile = getProfile();
  if (blockerKey && BLOCKER_META[blockerKey]) {
    profile.blockers[blockerKey] = (profile.blockers[blockerKey] || 0) + 1;
    profile.logs.unshift({
      id: `log_${Date.now()}`,
      taskTitle: taskTitle || '5 分钟微启动',
      blockerKey,
      blockerLabel: BLOCKER_META[blockerKey].label,
      minutes,
      createdAt: Date.now(),
      timeText: formatTimeShort(Date.now())
    });
    if (profile.logs.length > 30) {
      profile.logs = profile.logs.slice(0, 30);
    }
  }

  if (futureNote && futureNote.trim()) {
    profile.futureNotes.unshift({
      id: `note_${Date.now()}`,
      content: futureNote.trim(),
      taskTitle: taskTitle || '',
      createdAt: Date.now(),
      timeText: formatTimeShort(Date.now())
    });
    if (profile.futureNotes.length > 20) {
      profile.futureNotes = profile.futureNotes.slice(0, 20);
    }
  }

  saveProfile(profile);
  return { stats, profile };
}

function getStats() {
  let stats;
  try {
    stats = wx.getStorageSync(KEYS.STATS);
  } catch (e) {
    stats = null;
  }
  if (!stats || typeof stats !== 'object') {
    stats = defaultStats();
  }
  const today = getTodayStr();
  if (stats.todayDate !== today) {
    stats.todayDate = today;
    stats.todayStartCount = 0;
  }
  return stats;
}

function saveStats(stats, syncRemote = true) {
  wx.setStorageSync(KEYS.STATS, stats);
  if (syncRemote) {
    firebase.pushNode('stats', stats);
  }
}

function getProfile() {
  let profile;
  try {
    profile = wx.getStorageSync(KEYS.PROFILE);
  } catch (e) {
    profile = null;
  }
  if (!profile || typeof profile !== 'object') {
    return defaultProfile();
  }
  return {
    blockers: Object.assign(
      { no_clue: 0, too_hard: 0, too_boring: 0, perfectionism: 0 },
      profile.blockers || {}
    ),
    logs: Array.isArray(profile.logs) ? profile.logs : [],
    futureNotes: Array.isArray(profile.futureNotes) ? profile.futureNotes : []
  };
}

function saveProfile(profile, syncRemote = true) {
  wx.setStorageSync(KEYS.PROFILE, profile);
  if (syncRemote) {
    firebase.pushNode('profile', profile);
  }
}

/**
 * 载入演示数据（包含本月日程 + 即将到来的测验/作业，方便即刻体验首页提醒）
 */
function seedDemoData() {
  const now = new Date();
  const nowTs = now.getTime();

  const demoSchedules = [
    {
      id: 'ds_1',
      title: '数学小测',
      date: addDaysYMD(now, 1),
      tagKey: 'exam',
      tagLabel: '测验',
      urgency: 'high',
      done: false,
      createdAt: nowTs - 10000
    },
    {
      id: 'ds_2',
      title: '高数作业提交',
      date: addDaysYMD(now, 0),
      tagKey: 'homework',
      tagLabel: '作业',
      urgency: 'high',
      done: false,
      createdAt: nowTs - 9000
    },
    {
      id: 'ds_3',
      title: '英语听力复习',
      date: addDaysYMD(now, 2),
      tagKey: 'review',
      tagLabel: '复习',
      urgency: 'medium',
      done: false,
      createdAt: nowTs - 8000
    },
    {
      id: 'ds_4',
      title: '物理测验',
      date: addDaysYMD(now, 4),
      tagKey: 'exam',
      tagLabel: '测验',
      urgency: 'high',
      done: false,
      createdAt: nowTs - 7000
    },
    {
      id: 'ds_5',
      title: 'AI 比赛报名',
      date: addDaysYMD(now, 5),
      tagKey: 'contest',
      tagLabel: '比赛',
      urgency: 'medium',
      done: false,
      createdAt: nowTs - 6000
    },
    {
      id: 'ds_6',
      title: '整理笔记',
      date: addDaysYMD(now, -2),
      tagKey: 'daily',
      tagLabel: '日常',
      urgency: 'low',
      done: true,
      createdAt: nowTs - 5000
    },
    {
      id: 'ds_7',
      title: '实验报告 DDL',
      date: addDaysYMD(now, 1),
      tagKey: 'homework',
      tagLabel: '作业',
      urgency: 'medium',
      done: false,
      createdAt: nowTs - 4000
    }
  ];

  const demoTasks = [
    {
      id: 'demo_1',
      title: '期末论文初稿',
      category: '写作',
      steps: [
        { text: '新建文档，先敲下标题', done: true },
        { text: '随手写 3 行“烂句子”当草稿', done: false },
        { text: '改成 3 个小标题', done: false }
      ],
      status: 'started',
      ifThen: { condition: '晚8点坐到桌前', action: '新建文档写标题' },
      createdAt: nowTs - 3600 * 1000 * 4,
      startedAt: nowTs - 3600 * 1000 * 2,
      completedAt: null,
      blocker: 'perfectionism',
      focusMinutes: 8,
      futureNote: '先写个烂开头，动起来就轻松了。'
    },
    {
      id: 'demo_2',
      title: '高数第三章作业',
      category: '作业',
      steps: [
        { text: '翻到第三章，先不动笔', done: false },
        { text: '只看第 1 题写个思路', done: false },
        { text: '卡住标问号跳过', done: false }
      ],
      status: 'todo',
      ifThen: { condition: '洗完澡坐下', action: '翻开练习册' },
      createdAt: nowTs - 3600 * 1000 * 3,
      startedAt: null,
      completedAt: null,
      blocker: '',
      focusMinutes: 0,
      futureNote: ''
    },
    {
      id: 'demo_3',
      title: '背六级高频词',
      category: '背诵',
      steps: [
        { text: '翻到单词页扫一眼', done: true },
        { text: '出声读 5 个词', done: true },
        { text: '合书复述 1 个', done: true }
      ],
      status: 'done',
      ifThen: { condition: '晚饭后坐下', action: '读 5 个词' },
      createdAt: nowTs - 3600 * 1000 * 6,
      startedAt: nowTs - 3600 * 1000 * 5,
      completedAt: nowTs - 3600 * 1000 * 4.5,
      blocker: 'too_boring',
      focusMinutes: 6,
      futureNote: ''
    }
  ];

  const demoStats = {
    todayDate: getTodayStr(),
    todayStartCount: 3,
    totalStartCount: 9,
    completedCount: 4,
    focusMinutes: 52
  };

  const demoProfile = {
    blockers: {
      no_clue: 3,
      too_hard: 2,
      too_boring: 1,
      perfectionism: 4
    },
    logs: [
      {
        id: 'dlog_1',
        taskTitle: '期末论文初稿',
        blockerKey: 'perfectionism',
        blockerLabel: '怕做不好',
        minutes: 8,
        createdAt: nowTs - 3600 * 1000 * 2,
        timeText: formatTimeShort(nowTs - 3600 * 1000 * 2)
      },
      {
        id: 'dlog_2',
        taskTitle: '背六级高频词',
        blockerKey: 'too_boring',
        blockerLabel: '太无聊',
        minutes: 6,
        createdAt: nowTs - 3600 * 1000 * 5,
        timeText: formatTimeShort(nowTs - 3600 * 1000 * 5)
      }
    ],
    futureNotes: [
      {
        id: 'dnote_1',
        content: '先写个烂开头，动起来就轻松了。',
        taskTitle: '期末论文初稿',
        createdAt: nowTs - 3600 * 1000 * 2,
        timeText: formatTimeShort(nowTs - 3600 * 1000 * 2)
      }
    ]
  };

  saveSchedules(demoSchedules, false);
  saveTasks(demoTasks, false);
  saveStats(demoStats, false);
  saveProfile(demoProfile, false);
  firebase.pushAll({
    schedules: demoSchedules,
    tasks: demoTasks,
    stats: demoStats,
    profile: demoProfile
  });
}

function clearAllData() {
  const emptyStats = defaultStats();
  const emptyProfile = defaultProfile();
  saveSchedules([], false);
  saveTasks([], false);
  saveStats(emptyStats, false);
  saveProfile(emptyProfile, false);
  firebase.pushAll({
    schedules: [],
    tasks: [],
    stats: emptyStats,
    profile: emptyProfile
  });
}

module.exports = {
  SCHEDULE_TAGS,
  SCHEDULE_TAG_MAP,
  URGENCY_LEVELS,
  URGENCY_MAP,
  BLOCKER_META,
  BLOCKER_LIST,
  formatDateYMD,
  getTodayStr,
  initStorage,
  syncFromFirebase,
  getSchedules,
  saveSchedules,
  getTagMeta,
  createScheduleItem,
  toggleScheduleDone,
  deleteScheduleItem,
  getUpcomingExamOrHomework,
  getScheduleAnalytics,
  getTasks,
  saveTasks,
  getTaskById,
  createTask,
  updateTask,
  deleteTask,
  markTaskStarted,
  toggleTaskStep,
  recordSessionWrapUp,
  getStats,
  saveStats,
  getProfile,
  saveProfile,
  seedDemoData,
  clearAllData
};
