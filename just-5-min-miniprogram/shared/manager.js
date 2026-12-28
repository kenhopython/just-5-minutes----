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
      itemId:'', flash:'', deleting:'', focus:false, ready:false },
    onLoad(options={}) { this.fromEditor = options.fromEditor === '1'; },
    onShow() { this.refreshFromStorage(); },
    refreshFromStorage() {
      const list = people ? store.getContacts() : store.getTags();
      this.setData({ rows:list.map(t => ({ ...t, tint:t[colorKey], initial:t.name.slice(0,1) })) });
    },
    list() { return people ? store.getContacts() : store.getTags(); },
    open(e) {
      const item = this.list().find(x => x.id === e.currentTarget.dataset.id);
      this.setData({ itemId:item ? item.id : '', value:item ? item.name : '', visible:true,
        ready:!!item, color:item ? item[colorKey] : palette[this.data.rows.length % palette.length] });
      wx.nextTick(() => this.setData({ focus:true }));
    },
    close() { this.setData({ visible:false, focus:false }); },
    noop() {},
    typeName(e) { this.setData({ value:e.detail.value, ready:!!e.detail.value.trim() }); },
    pick(e) { this.setData({ color:e.currentTarget.dataset.color }); },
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
