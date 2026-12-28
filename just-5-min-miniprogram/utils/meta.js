const URGENCY_LEVELS = [
  { key: 'high', label: '急', color: '#C85A53', bg: '#FDECEC' },
  { key: 'medium', label: '中', color: '#C47A2C', bg: '#FFF4E2' },
  { key: 'low', label: '缓', color: '#5A8A73', bg: '#EBF4EF' }
];



/**
 * 四类核心卡点（文案精炼、温和不羞辱）
 */
const BLOCKER_META = {
  no_clue: {
    key: 'no_clue',
    label: '不知怎么下手',
    color: '#5A8A73',
    response: '下次先试试翻开第一页。'
  },
  too_hard: {
    key: 'too_hard',
    label: '太难了',
    color: '#C47A2C',
    response: '可以先挑一道熟悉的题热身。'
  },
  too_boring: {
    key: 'too_boring',
    label: '太无聊',
    color: '#6E7FA3',
    response: '试着换一种做法，比如读出声。'
  },
  perfectionism: {
    key: 'perfectionism',
    label: '怕做不好',
    color: '#B86B6B',
    response: '先试一版，稍后再慢慢改。'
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
    todayFocusMinutes: 0,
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

module.exports = { URGENCY_LEVELS, BLOCKER_LIST, BLOCKER_META, formatDateYMD, getTodayStr, addDaysYMD, formatTimeShort, defaultProfile, defaultStats };
