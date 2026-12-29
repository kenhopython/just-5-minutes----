const years = require('./calendar-data');
const terms = '小寒 大寒 立春 雨水 惊蛰 春分 清明 谷雨 立夏 小满 芒种 夏至 小暑 大暑 立秋 处暑 白露 秋分 寒露 霜降 立冬 小雪 大雪 冬至'.split(' ');
const holidays = {
  '01-01':'元旦','05-01':'劳动节','06-01':'儿童节','10-01':'国庆节',
  '12-20':'回归日','12-24':'平安夜','12-25':'圣诞节'
};
const festivals = {101:'春节',115:'元宵节',505:'端午节',707:'七夕',815:'中秋节',909:'重阳节',1208:'腊八'};
const days = '初一 初二 初三 初四 初五 初六 初七 初八 初九 初十 十一 十二 十三 十四 十五 十六 十七 十八 十九 二十 廿一 廿二 廿三 廿四 廿五 廿六 廿七 廿八 廿九 三十'.split(' ');

function caption(date) {
  const [y,m,d] = date.split('-').map(Number);
  const jan = Date.UTC(y,0,1);
  const n = (Date.UTC(y,m-1,d)-jan)/86400000;
  const janWeekday = new Date(jan).getUTCDay();
  let text = holidays[date.slice(5)];
  let lunar = '';
  if (years[y]) {
    const [months,solar] = years[y];
    let index = 0;
    while (months[index+2] <= n) index+=2;
    const month = months[index+1];
    const day = n-months[index]+1;
    lunar = days[day-1];
    const term = (m-1)*2;
    if (day === 1 && month === 1) text = '春节';
    if (!text && month===12 && months[index+2]===n+1) text = '除夕';
    if (!text && solar[term]===d) text = terms[term];
    if (!text && solar[term+1]===d) text = terms[term+1];
    if (!text && month>0) text = festivals[month*100+day];
  }
  if (text) return {caption:text, holiday:true};
  // 星期日是每周首日，包含元旦的一周为第一周。
  const week = (n+janWeekday)%7===0 ? (1+Math.floor((n+janWeekday)/7))+'周' : '';
  return { caption:week || lunar, holiday:false };
}

module.exports = caption;
