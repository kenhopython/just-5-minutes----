const insights = require('./insights');

let initialized = false;
async function invoke(data, timeout) {
  if (!wx.cloud || !wx.cloud.callFunction) return null;
  let timer;
  try {
    if (!initialized) {
      wx.cloud.init({traceUser:false});
      initialized = true;
    }
    const result = await Promise.race([
      wx.cloud.callFunction({name:'studyChat', data}),
      new Promise(resolve=>{timer=setTimeout(()=>resolve(null),timeout);})
    ]);
    return result && result.result;
  } catch (_) {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

// 仅检查服务状态。打开页面不传对话、个人资料或学习记录。
async function ready() {
  const result = await invoke({action:'status'},5000);
  return !!(result && result.ready === true);
}

function summary(d) {
  const {todayFocusMinutes,focusMinutes,todayStartCount,totalStartCount} = d.stats;
  const counts = rows=>rows.map(r=>r.count);
  return {
    todayFocusMinutes,focusMinutes,todayStartCount,totalStartCount,
    completion:d.completion,total:d.total,
    times:counts(d.times), urgency:counts(d.urgency),
    blockers:d.blockers.map(b=>({id:b.id,count:b.count}))
  };
}

async function ask(question,history,board) {
  const messages=[];
  // 不把离线问题、失败记录或其他会话传给模型。
  for (const t of history.filter(t=>t.source==='online' && (board || !t.withStats)).slice(-5)) {
    messages.push({role:'user',content:t.question},{role:'assistant',content:t.answer.slice(0,2400)});
  }
  messages.push({role:'user',content:question});
  const payload = {action:'chat',messages};
  if (board) payload.summary = summary(board);
  const response = await invoke(payload,38000);
  return response && typeof response.answer==='string' ? response.answer.trim() : '';
}

function localAnswer(question,d) {
  if (!d) return '本地模式不使用学习记录时，可以先选一件事，写下五分钟内能完成的动作。比如打开笔记，只列三个关键词。';
  const report = insights.localReport(d);
  if (/专注|專注|时长|時長|分鐘|分钟|几次|幾次/.test(question)) {
    return '今天启动了 '+d.stats.todayStartCount+' 次，累计专注 '+d.stats.todayFocusMinutes+' 分钟。\n\n'+
      (d.stats.todayStartCount ? '下一轮开始前，先写下刚才停在哪一步。' : '试着从清单里选一件最容易开始的事，先做 5 分钟。');
  }
  if (/时段|時段|时间|時間|几点|幾點|什么时候|何時/.test(question)) {
    return (d.peak ? '你最常把复习安排在'+d.peak+'。这是计划时间，实际专注效果还需要更多记录。' :
      '目前没有带时间的复习或自修安排，还看不出哪个时段更常用。')+
      '\n\n试试连续两天在不同时段复习同一门课，每次结束后记下完成了几题。';
  }
  if (/拖延|卡住|卡点|卡點|开始|開始|第一步/.test(question)) {
    return report.lines[1]+'\n\n'+report.advice;
  }
  if (/分析|回顾|回顧|完成|总结|總結/.test(question)) {
    return report.lines.join('\n')+'\n\n下一步可以试试：'+report.advice;
  }
  return '本地分析可以帮你回顾专注时间、完成率和常见卡点。试试问「我今天专注了多久？」或「怎么迈出第一步？」';
}

module.exports = { ready, ask, localAnswer, summary };
