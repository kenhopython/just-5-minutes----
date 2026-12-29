const store = require('../utils/storage');
const { id, palette } = require('../utils/schema');
const ui = require('../utils/ui');
module.exports = function manager(page) {
  const people = page === 'contacts';
  const node = people ? 'contacts' : 'tags';
  const colorKey = people ? 'avatarColor' : 'color';
  const label = people ? '联系人' : '标签';
  return {
    data: { people, label, palette, rows:[], visible:false, value:'', color:palette[0],
      dragFrom:-1, dragTo:-1, dragOffset:0, dragHeight:0,
      itemId:'', flash:'', deleting:'', focus:false, ready:false },
    onLoad(options={}) { this.fromEditor = options.fromEditor === '1'; },
    onShow() { this.refreshFromStorage(); },
    onHide() { this.cancelSort(); },
    onUnload() { this.cancelSort(); },
    refreshFromStorage() {
      this.cancelSort();
      const list = people ? store.getContacts() : store.getTags();
      this.setData({ rows:list.map(t => ({ ...t, tint:t[colorKey], initial:t.name.slice(0,1) })) });
    },
    list() { return people ? store.getContacts() : store.getTags(); },
    open(e) {
      if (this.sorting) return;
      const item = this.list().find(x => x.id === e.currentTarget.dataset.id);
      this.setData({ itemId:item ? item.id : '', value:item ? item.name : '', visible:true,
        ready:!!item, color:item ? item[colorKey] : palette[this.data.rows.length % palette.length] });
      wx.nextTick(() => this.setData({ focus:true }));
    },
    close() { this.setData({ visible:false, focus:false }); },
    noop() {},
    typeName(e) { this.setData({ value:e.detail.value, ready:!!e.detail.value.trim() }); },
    pick(e) { this.setData({ color:e.currentTarget.dataset.color }); },
    beginSort(e) {
      const from = Number(e.currentTarget.dataset.index);
      const { rows, visible, deleting } = this.data;
      if (!people || visible || deleting || this.sorting || rows.length<2 || !rows[from] || e.touches.length!==1) return;
      const y = e.touches[0].clientY;
      const drag = {from, y, startY:y, ids:rows.map(row=>row.id), height:wx.getWindowInfo().windowHeight};
      this.sorting = drag;
      this.setData({dragFrom:from, dragTo:from, dragOffset:0, flash:''});
      this.createSelectorQuery().selectAll('.contact-item').boundingClientRect()
        .selectViewport().scrollOffset().exec(([rects,scroll])=>{
          if (this.sorting!==drag) return;
          if (!rects || rects.length!==rows.length || !scroll) return this.cancelSort();
          drag.rects = rects;
          drag.startScroll = drag.scroll = scroll.scrollTop;
          this.setData({dragHeight:rects[from].height});
          this.positionSort();
          if (drag.released) this.finishSort();
        });
    },
    moveSort(e) {
      const drag = this.sorting;
      if (!drag || drag.released) return;
      if (e.touches.length!==1) return this.cancelSort();
      drag.y = e.touches[0].clientY;
      this.positionSort();
    },
    onPageScroll(e) {
      if (!this.sorting || !this.sorting.rects) return;
      this.sorting.scroll = e.scrollTop;
      this.positionSort();
    },
    positionSort() {
      const drag = this.sorting;
      if (!drag || !drag.rects) return;
      const {rects,from,y,scroll,startScroll} = drag;
      const row = rects[from];
      const delta = y-drag.startY + scroll-startScroll;
      const offset = Math.max(rects[0].top-row.top, Math.min(delta,rects[rects.length-1].bottom-row.bottom));
      // 相邻行的中心跨过拖动行的边缘时让位，放手前不改变真实顺序。
      let to = from;
      while (to>0 && row.top+offset<rects[to-1].top+rects[to-1].height/2) to--;
      while (to<rects.length-1 && row.bottom+offset>rects[to+1].top+rects[to+1].height/2) to++;
      this.setData({dragTo:to, dragOffset:offset});
      const direction = y<50 && to>0 && scroll>0 ? -1 : y>drag.height-50 && to<rects.length-1 ? 1 : 0;
      if (!direction || Math.abs(y-drag.startY)<5) {
        clearInterval(drag.timer);
        drag.timer=null;
      } else if (!drag.timer) {
        drag.timer=setInterval(()=>{
          wx.pageScrollTo({scrollTop:Math.max(0,drag.scroll+drag.direction*10),duration:0});
        },32);
      }
      drag.direction=direction;
    },
    cancelSort() {
      if (!this.sorting) return;
      clearInterval(this.sorting.timer);
      this.sorting=null;
      this.setData({dragFrom:-1,dragTo:-1,dragOffset:0});
    },
    finishSort(e) {
      const drag=this.sorting;
      if (!drag) return;
      if (e && e.changedTouches && e.changedTouches.length) drag.y=e.changedTouches[0].clientY;
      if (!drag.rects) { drag.released=true; return; }
      this.positionSort();
      const to=this.data.dragTo;
      this.cancelSort();
      if (to===drag.from) return;
      const list=this.list();
      if (list.length===drag.ids.length && list.every((item,i)=>item.id===drag.ids[i])) {
        const [item]=list.splice(drag.from,1);
        list.splice(to,0,item);
        store.saveCollection(node,list);
      } else ui.toast('列表已更新，请重新排序');
      this.refreshFromStorage();
    },
    move(e) {
      const list = this.list();
      const { index, step } = e.currentTarget.dataset;
      const i = Number(index), j = i + Number(step);
      if (!list[j]) return;
      [list[i],list[j]] = [list[j],list[i]];
      store.saveCollection(node,list);
      this.setData({ flash:list[j].id });
      this.refreshFromStorage();
    },
    save() {
      const list = this.list();
      const { color, itemId } = this.data;
      const name = this.data.value.trim();
      if (!name) return;
      if (list.some(t => t.id !== itemId && t.name === name)) return ui.toast('名称已存在');
      const index = list.findIndex(t => t.id === itemId);
      if (itemId && index < 0) return ui.toast('记录已移除');
      const item = { ...(index >= 0 ? list[index] : {id:id(node)}), name, [colorKey]:color };
      if (people && !item.openid) item.openid = '';
      if (index >= 0) list[index] = item;
      else list.push(item);
      store.saveCollection(node,list);
      this.close();
      if (index < 0 && this.fromEditor) {
        this.getOpenerEventChannel().emit('created',{id:item.id});
        wx.navigateBack();
        return;
      }
      this.setData({ flash:item.id });
      this.refreshFromStorage();
      if (index < 0) wx.pageScrollTo({ selector:'.arrive', duration:220 });
    },
    remove() {
      const target = this.data.itemId;
      ui.confirm('删除' + label + '？','将从所有事项和日程中移除这项关联。','删除',() => {
        this.close();
        this.setData({ deleting:target });
        setTimeout(() => {
          store.saveCollection(node,this.list().filter(e => e.id !== target));
          this.setData({ deleting:'' });
          this.refreshFromStorage();
        },230);
      });
    }
  };
};
