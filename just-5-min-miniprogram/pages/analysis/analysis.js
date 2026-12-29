const insights = require('../../utils/insights');
const chat = require('../../utils/studyChat');
const ui = require('../../utils/ui');

Page({
  data:{
    questions:['帮我分析学习情况','我今天专注了多久？','我最常在哪个时段复习？','总想拖延，怎么迈出第一步？'],
    turns:[], draft:'', canSend:false, pending:false, online:false, checking:true,
    withStats:true, scrollTarget:'', keyboard:0, consent:false
  },
  onLoad() {
    this.serial=0;
    const session = getApp().globalData.studyChat;
    if (session) this.setData(session,()=>this.toEnd());
    this.checkService();
  },
  async checkService() {
    this.setData({checking:true});
    const online = await chat.ready();
    if (!this.closed) this.setData({checking:false,online});
  },
  onUnload() {
    this.closed=true;
    this.serial++;
    this.save();
  },
  save() {
    const {turns,draft,canSend,withStats,consent} = this.data;
    const finished = turns.filter(t=>!t.pending);
    const interrupted = turns.find(t=>t.pending);
    getApp().globalData.studyChat = {
      turns:finished, draft:interrupted && !draft ? interrupted.question : draft,
      canSend:canSend || !!interrupted, withStats, consent
    };
  },
  input(e) {
    const draft = e.detail.value;
    this.setData({draft,canSend:!!draft.trim()});
  },
  keyboardChanged(e) {
    this.setData({keyboard:Math.max(0,e.detail.height || 0)},()=>this.toEnd());
  },
  toEnd() {
    if (!this.data.turns.length || this.closed) return;
    this.setData({scrollTarget:''},()=>this.setData({scrollTarget:'bottom'}));
  },
  toggleStats() {
    if (this.data.pending || this.confirming) return;
    this.setData({withStats:!this.data.withStats, consent:false});
  },
  suggest(e) { return this.send(this.data.questions[e.currentTarget.dataset.index]); },
  submit(e) {
    const value = e && e.type==='confirm' ? e.detail.value : this.data.draft;
    return this.send(value);
  },
  retry() {
    const last=this.data.turns[this.data.turns.length-1];
    if (last && last.failed) return this.send(last.question,true);
  },
  async send(value,retry=false) {
    const question = (value || '').trim();
    if (!question || this.data.pending || this.confirming || this.closed) return;
    if (this.data.checking) return ui.toast('正在连接，请稍后再试');
    const {online,withStats,consent} = this.data;
    if (online && !consent) {
      this.confirming=true;
      const approved=await new Promise(resolve=>wx.showModal({
        title:'使用在线问答？',
        content:'问题和最近 5 轮在线对话会发送给智谱 GLM。'+
          (withStats?'还会附上完成率、启动次数、专注时长、复习时段、紧急度和卡点统计。':'不附加学习统计。')+
          '请勿输入个人敏感信息。',
        confirmText:'发送',cancelText:'取消',confirmColor:'#31674F',
        success:r=>resolve(r.confirm),fail:()=>resolve(false)
      }));
      this.confirming=false;
      if (!approved || this.closed) return;
      this.setData({consent:true});
    }
    const id=++this.serial;
    const history = retry ? this.data.turns.slice(0,-1) : this.data.turns.slice(-29);
    const turn = {question,answer:'',pending:true};
    this.setData({turns:history.concat(turn),pending:true,...(retry?{}:{draft:'',canSend:false})},()=>this.toEnd());
    const board = withStats ? insights.dashboard() : null;
    const answer = online ? await chat.ask(question,history,board) : '';
    if (this.closed || id!==this.serial) return;
    const reply = {
      question,withStats,answer:answer || chat.localAnswer(question,board),
      source:answer?'online':'local',failed:online && !answer
    };
    this.setData({turns:history.concat(reply),pending:false},()=>this.toEnd());
    this.save();
  },
  stop() {
    if (!this.data.pending) return;
    this.serial++;
    const turns=this.data.turns.slice();
    const {question}=turns.pop();
    this.setData({turns,pending:false,draft:question,canSend:true});
  },
  resetChat() {
    if (this.confirming || (!this.data.turns.length && !this.data.draft)) return;
    ui.confirm('开始新对话？','当前对话和输入的内容会清除。','新对话',()=>{
      this.serial++;
      this.setData({turns:[],pending:false,draft:'',canSend:false,consent:false,scrollTarget:''});
      getApp().globalData.studyChat=null;
    });
  }
});
