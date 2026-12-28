const DAY = 86400000;
const holidays = {
  2026: '0101 0217 0218 0219 0403 0404 0405 0501 0524 0619 0926 1001 1002 1018 1102 1208 1220 1222 1224 1225',
  2027: '0101 0206 0207 0208 0326 0327 0405 0501 0513 0609 0916 1001 1002 1008 1102 1208 1220 1222 1224 1225'
};
const lunarEves = ['2026-02-16', '2027-02-05'];
const springBreak = ['2026-02-17', '2026-02-18', '2026-02-19', '2027-02-06', '2027-02-07', '2027-02-08'];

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
  // 常规阅览时段，跨午夜的结束时间可超过 1440 分钟。
  if (!hours || hours === 'room' || hours === 'cafe') return null;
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

module.exports = { distance, describeDistance, describeHours, opening, macauTime, clock };
