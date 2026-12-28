const store = require('./storage');
const { AI_CONFIG } = require('./breakdown');

const tips = [
  { title:'把第一步缩小', text:'把「写报告」改成「打开文档，写一句开头」。' },
  { title:'给开始一个提示', text:'把动作接在每天的习惯后面，例如放下书包就翻开笔记。' },
  { title:'给明天留个开头', text:'收工前记下下一道题的页码，回来就能继续。' }
];

function bars(rows) {
  const total = rows.reduce((sum,r) => sum + r.count,0);
  return rows.map(r => ({ ...r, percent:total ? Math.round(100*r.count/total) : 0 }));
}
function ranked(rows) { return rows.filter(x => x.count > 0).sort((a,b) => b.count - a.count); }

function dashboard() {
  const tasks = store.getTasks();
  const events = store.getSchedules();
  const all = tasks.concat(events);
  const profile = store.getProfile();
  const blockers = bars(store.BLOCKER_LIST.map(b => ({
    name:b.label, id:b.key, count:profile.blockers[b.key], color:b.color
  })));
  const tags = ranked(bars(store.getTags().map(t => ({
    ...t, count:all.filter(x => x.tagIds.includes(t.id)).length
  }))));
  const people = ranked(store.getContacts().map(c => ({
    id:c.id, name:c.name, count:all.filter(x => x.contactIds.includes(c.id)).length
  }))).slice(0,3);
  const venues = ranked(store.getPlaces().map(p => ({
    id:p.id, name:p.name, count:events.filter(x => x.placeId === p.id).length
  }))).slice(0,3);
  const studyTags = tags.filter(t => ['review','study'].includes(t.id) || /复习|自修|温习/.test(t.name));
  const times = [{name:'早',count:0},{name:'午',count:0},{name:'晚',count:0}];
  for (const s of events) {
    if (!s.time || !studyTags.some(t => s.tagIds.includes(t.id))) continue;
    const hour = Number(s.time.split(':')[0]);
    times[hour < 12 ? 0 : hour < 18 ? 1 : 2].count++;
  }
  const urgency = store.URGENCY_LEVELS.map(u => ({
    name:u.label, count:events.filter(e => e.urgency === u.key).length
  }));
  const done = all.filter(e => e.done || e.status === 'done').length;
  const highest = Math.max(...times.map(t => t.count));
  const peak = times.filter(t=>t.count && t.count===highest)
    .map(t=>({早:'上午',午:'下午',晚:'晚上'})[t.name]).join('、');
  return { stats:store.getStats(), blockers, tags, people, venues, times:bars(times), urgency, peak,
    total:all.length, completion:all.length ? Math.round(done * 100 / all.length) : 0 };
}

function localReport(d) {
  const hard = ranked(d.blockers)[0];
  const period = ranked(d.times)[0];
  const first = d.tags[0];
  const lines = [
    d.total ? '事项和日程的完成率为 ' + d.completion + '%。' : '还没有事项或日程记录。',
    hard ? '最常遇到的卡点是「' + hard.name + '」。' : '暂时没有记录到卡点。',
    first ? '最常用的标签是「' + first.name + '」。' : '加上标签后可以观察学习分布。'
  ];
  if (period) lines.push('复习多安排在' + d.peak + '。');
  else if (d.venues.length) lines.push('最常选的地点是' + d.venues[0].name + '。');
  const advice = { no_clue:'先把要用的书翻到第一题。', too_hard:'只选最熟悉的一道题，做 5 分钟。',
    too_boring:'定一个 5 分钟的小目标，到点就休息。', perfectionism:'先写两句草稿，暂时不修改。' };
  return { lines, advice:hard ? advice[hard.id] : '选一件想做的事，给它写一个具体的第一步。', source:'本地分析' };
}

function request(url, method, data) {
  if (!url) return Promise.resolve(null);
  return new Promise(resolve => wx.request({
    url, method, data, timeout:6000,
    success:res => resolve(res.statusCode >= 200 && res.statusCode < 300 ? res.data : null),
    fail:() => resolve(null)
  })).catch(() => null);
}
async function analyze(d) {
  if (!AI_CONFIG.enabled || !AI_CONFIG.analysisEndpoint) return localReport(d);
  // 仅在用户点击后提交汇总值。联系人、标题、笔记和经纬度不出现在分析请求中。
  const { stats, blockers, times, urgency, completion, total } = d;
  const brief = rows => rows.map(({ name, count }) => ({ name,count }));
  const response = await request(AI_CONFIG.analysisEndpoint,'POST',{
    stats, blockers:brief(blockers), times:brief(times), urgency, completion, total,
    tags:brief(d.tags), venues:brief(d.venues),
    instruction:'根据汇总给出 3–4 条简短结论 lines 和一条可行建议 advice，每条不超过 40 字。'
  });
  const valid = x => typeof x === 'string' && x.trim() && Array.from(x).length <= 40;
  if (!response || !Array.isArray(response.lines) || !valid(response.advice)) return localReport(d);
  const lines = response.lines.filter(valid).slice(0,4);
  return lines.length >= 3 ? { lines, advice:response.advice, source:'AI 分析' } : localReport(d);
}
async function getTips() {
  const data = await request(AI_CONFIG.tipsEndpoint,'GET');
  const list = Array.isArray(data) && data.filter(t => t && typeof t.title === 'string' && typeof t.text === 'string');
  return list && list.length ? list.slice(0,10) : tips;
}
module.exports = { dashboard, analyze, getTips, tips };
