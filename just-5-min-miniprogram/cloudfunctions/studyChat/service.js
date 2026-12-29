// 云端只接受文本对话与固定统计字段。模型、地址、密钥及系统提示均由服务端控制。
function validConfig(config) {
  if (!config.apiKey || !config.model) return false;
  try {
    const url = new URL(config.url);
    return url.protocol==='https:' && !url.username && !url.password;
  } catch (_) { return false; }
}

function prompt(summary) {
  const base = '你是「小五」，帮助学生管理学习和拖延。用提问者的语言和简繁体回答。'+
    '先直接回答问题，再建议一个具体、五分钟内能开始的行动。用简短自然的纯文本，必要时分点。'+
    '不要虚构记录或推断个人身份。统计是汇总值，安排时段不代表效率，样本不足时说明。';
  if (!summary) return base+'没有提供学习统计，可以询问用户的实际情况。';
  const count=n=>Number.isSafeInteger(n) && n>=0 ? n : 0;
  const series=(keys,values)=>keys.map((k,i)=>k+count(values && values[i])).join('、');
  const blocks = Array.isArray(summary.blockers) ? summary.blockers : [];
  const blockers = ['no_clue','too_hard','too_boring','perfectionism'].map(id=>{
    const row=blocks.find(b=>b && b.id===id);
    return row && row.count;
  });
  return base+'\n今天启动次数 '+count(summary.todayStartCount)+'，专注分钟 '+count(summary.todayFocusMinutes)+
    '；累计启动次数 '+count(summary.totalStartCount)+'，专注分钟 '+count(summary.focusMinutes)+
    '；事项和日程共 '+count(summary.total)+' 条，完成率 '+Math.min(100,count(summary.completion))+'%。'+
    '\n复习安排次数 '+series(['上午','下午','晚上'],summary.times)+
    '\n日程紧急度数量 '+series(['急','中','缓'],summary.urgency)+
    '\n卡点次数 '+series(['无从下手','太难','无聊','担心做不好'],blockers);
}

async function handle(event,config,request=globalThis.fetch) {
  const ready = validConfig(config) && typeof request==='function';
  if (event.action==='status') return {ready};
  if (!ready) return {error:'NOT_READY'};
  const messages=event.messages;
  if (event.action!=='chat' || !Array.isArray(messages) || messages.length>11 || messages.length%2!==1) {
    return {error:'INVALID'};
  }
  const clean = [{role:'system',content:prompt(event.summary)}];
  for (let i=0;i<messages.length;i++) {
    const role=i%2===0 ? 'user' : 'assistant';
    const item=messages[i];
    if (!item || item.role!==role || typeof item.content!=='string' || !item.content.trim() ||
        item.content.length>(i%2===0?1000:2400)) return {error:'INVALID'};
    clean.push({role,content:item.content.trim()});
  }
  const body={model:config.model,messages:clean,stream:false,max_tokens:1024};
  if (/^glm-4\.[67]/i.test(config.model)) body.thinking={type:'disabled'};
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(),30000);
  try {
    const res=await request(config.url,{
      method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+config.apiKey},
      redirect:'error',signal:controller.signal,body:JSON.stringify(body)
    });
    if (!res.ok) return {error:'UPSTREAM'};
    const data=await res.json();
    const answer=data?.choices?.[0]?.message?.content;
    return typeof answer==='string' && answer.trim() ?
      {answer:answer.trim().slice(0,6000)} : {error:'EMPTY'};
  } catch (_) {
    return {error:'UNAVAILABLE'};
  } finally {
    clearTimeout(timer);
  }
}
module.exports = {handle};
