// 只在本机计算。日期以澳门时间为准，不依赖设备时区。
const DAY = 86400000;
const holidays = {
  2026: '0101 0217 0218 0219 0403 0404 0405 0501 0524 0619 0926 1001 1002 1018 1102 1208 1220 1222 1224 1225',
  2027: '0101 0206 0207 0208 0326 0327 0405 0501 0513 0609 0916 1001 1002 1008 1102 1208 1220 1222 1224 1225'
};
const lunarEves = ['2026-02-16', '2027-02-05'];
const springBreak = ['2026-02-17', '2026-02-18', '2026-02-19', '2027-02-06', '2027-02-07', '2027-02-08'];
const urgency = { high: 0, medium: 1, low: 2 };

function clock(minute) {
  return String(Math.floor(minute / 60)).padStart(2, '0') + ':' + String(minute % 60).padStart(2, '0');
}

function macauTime(now) {
  const local = new Date(now + 8 * 3600000);
  return {
    today: local.toISOString().slice(0, 10),
    minute: local.getUTCHours() * 60 + local.getUTCMinutes(),
    dates: Array.from({ length: 8 }, (_, i) => new Date(local.getTime() + i * DAY).toISOString().slice(0, 10))
  };
}

function isHoliday(date) {
  const days = holidays[date.slice(0, 4)];
  return days && days.split(' ').includes(date.slice(5).replace('-', ''));
}

function opening(hours, date) {
  // 这里只列出常规阅览时段，非即时营业状态。跨夜的红街市不安排凌晨自修。
  if (hours === 'room' || hours === 'cafe') return null;
  if (hours === 'cuppa') return [450, 1170];
  if (hours === 'overnight') return [420, 1560];
  if (springBreak.includes(date) || (hours === 'day' && isHoliday(date))) return [];
  const start = new Date(date + 'T00:00:00Z').getUTCDay() === 1 ? 840 : 480;
  const end = lunarEves.includes(date) ? 840 : hours === 'late' ? 1440 : 1200;
  return end > start ? [start, end] : [];
}

function describeHours(period) {
  if (!period) return '时段待确认';
  if (!period.length) return '今日休馆';
  return clock(period[0]) + '–' + (period[1] > 1440 ? '次日 ' + clock(period[1] - 1440) : clock(period[1]));
}

// 同一城市内用等距圆柱近似，单位为米，不推断道路距离或交通耗时。
function distance(a, b) {
  const x = (a.longitude - b.longitude) * Math.cos((a.latitude + b.latitude) * Math.PI / 360);
  const y = a.latitude - b.latitude;
  return Math.sqrt(x*x + y*y) * 111195;
}

function describeDistance(m) {
  if (m < 50) return '< 50 m';
  return m < 1000 ? Math.round(m / 10) * 10 + ' m' : (m / 1000).toFixed(1) + ' km';
}

function nextTopic(day, time, schedules, tasks) {
  const work = schedules.filter(s => !s.done && !s.study && s.title && s.date >= day && s.date <= time.dates[7]
    && ['exam', 'homework', 'review', 'contest'].includes(s.tagKey));
  work.sort((a, b) => a.date.localeCompare(b.date) || (urgency[a.urgency] ?? 1) - (urgency[b.urgency] ?? 1));
  if (work.length) {
    const s = work[0];
    const d = time.dates.indexOf(s.date);
    const prefix = d === 0 ? '今天' : d === 1 ? '明天' : d + ' 天后';
    return { title: s.title, reason: prefix + ' · ' + s.tagLabel };
  }
  const task = tasks.find(t => t.status === 'started') || tasks.find(t => t.status === 'todo');
  if (task) return { title: task.title, reason: task.status === 'started' ? '继续上次任务' : '来自清单' };
  return { title: '整理一页笔记', reason: '自由自修' };
}

function findSlot(p, time, minutes, booked) {
  // 为出发至少预留 15 分钟。原有全天任务没有起止时间，只避开有时段的自修。
  for (let i = 0; i < time.dates.length; i++) {
    const date = time.dates[i];
    const period = opening(p.hours, date);
    if (period && !period.length) continue;
    // 时段不明时只给出待确认草案。自修室避开周日、公众假期和农历除夕。
    if (p.type === 'room' && (new Date(date + 'T00:00:00Z').getUTCDay() === 0
        || isHoliday(date) || lunarEves.includes(date))) continue;
    const [from, to] = period || (p.type === 'room' ? [960, 1200] : [660, 1080]);
    let start = Math.max(from, i === 0 ? Math.ceil((time.minute + 15) / 5) * 5 : 0);
    for (const event of booked) {
      if (event.date !== date) continue;
      const { start: a, end: b } = event.study;
      if (start < b && start + minutes > a) start = b;
    }
    const end = start + minutes;
    if (end <= Math.min(1350, to)) {
      return { date, start, end, unverified: !period, delay: i * 1440 + start - time.minute };
    }
  }
  return null;
}

function recommend({ places, origin, selectedId, minutes, schedules, tasks, customTopic, now = Date.now() }) {
  const time = macauTime(now);
  const booked = schedules.filter(s => !s.done && s.study && s.date >= time.today
    && (s.date !== time.today || s.study.end > time.minute))
    .sort((a,b) => a.date.localeCompare(b.date) || a.study.start - b.study.start);
  const rows = places.map(p => {
    const meters = origin ? distance(origin, p) : 0;
    return Object.assign({}, p, { meters, distanceText: origin ? describeDistance(meters) : '',
      todayHours: describeHours(opening(p.hours, time.today)), slot: findSlot(p, time, minutes, booked) });
  });
  rows.sort((a, b) => a.meters - b.meters || a.id - b.id);

  // 保留已加入的下一场，除非用户明确选择了另一个地点。
  const saved = booked.find(s => (!selectedId || selectedId === s.study.placeId)
    && rows.some(p => p.id === s.study.placeId));
  let chosen = rows.find(p => p.id === selectedId || (saved && p.id === saved.study.placeId));
  if (!chosen) {
    const candidates = rows.filter(p => p.slot);
    const known = candidates.filter(p => !p.slot.unverified);
    const ranked = known.length ? known : candidates;
    ranked.sort((a,b) => Math.floor(a.slot.delay / 30) - Math.floor(b.slot.delay / 30)
      || a.meters - b.meters || a.slot.delay - b.slot.delay || a.id - b.id);
    chosen = ranked[0] || rows[0];
  }
  if (!chosen) return { rows, chosen: null, plan: null };
  const slot = saved ? Object.assign({ date: saved.date }, saved.study) : chosen.slot;
  if (!slot) return { rows, chosen, plan: null };
  const topic = saved ? { title: saved.study.topic, reason: '已加入日程' }
    : customTopic ? { title: customTopic, reason: '自定主题' } : nextTopic(slot.date, time, schedules, tasks);
  const dayIndex = time.dates.indexOf(slot.date);
  const day = dayIndex === 0 ? '今天' : dayIndex === 1 ? '明天' : slot.date.slice(5).replace('-', '/');
  const range = clock(slot.start) + '–' + clock(slot.end);
  const plan = {
    topic: topic.title, reason: topic.reason, saved: !!saved, unverified: slot.unverified,
    placeId: chosen.id, date: slot.date, start: slot.start, end: slot.end,
    day, range, title: range + ' 自修 · ' + topic.title + ' @ ' + chosen.name
  };
  return { rows, chosen, plan };
}

module.exports = { distance, recommend, opening, macauTime };
