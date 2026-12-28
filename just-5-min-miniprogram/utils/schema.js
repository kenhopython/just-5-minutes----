const meta = require('./meta');
const { places } = require('./studyPlaces');
const { clock } = require('./studyPlanner');

const palette = ['#BC625C', '#BF7C34', '#487EAE', '#8868B4', '#518067', '#317F86', '#B45D83', '#766C5B', '#5C65AC', '#839047'];
const seedTags = ['测验','作业','复习','比赛','日常','自修'].map((name, i) => ({
  id: ['exam','homework','review','contest','daily','study'][i], name, color: palette[i]
}));
const settings = { nickname: '学习者', avatar: '小五', reminders: true, hiddenReminders: [], schemaVersion: 2 };
const list = value => Array.isArray(value) ? value : [];
const unique = values => Array.from(new Set(values));
const id = prefix => prefix + '_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2,9);

function defaults() {
  return {
    tasks: [], schedules: [], tags: seedTags.map(t => ({ ...t })), contacts: [],
    places: places.map(p => ({ ...p })), settings: { ...settings, hiddenReminders: [] },
    stats: meta.defaultStats(), profile: meta.defaultProfile()
  };
}

// 本机旧记录和旧云端快照共用这条路径。已迁移的记录不再解释旧分类。
function normalize(source) {
  const base = defaults();
  const tags = list(source.tags || base.tags).filter(t => t && t.id && t.name).map(t => ({ ...t }));
  const contacts = list(source.contacts).filter(c => c && c.id && c.name);
  const locations = list(source.places || base.places).filter(p => p && p.id && p.name);
  function tagFor(name) {
    let tag = tags.find(t => t.name === name);
    if (!tag) {
      tag = { name, id: id('tag'), color: palette[tags.length % palette.length] };
      tags.push(tag);
    }
    return tag.id;
  }
  function migrate(item, task) {
    const row = { ...item };
    const legacy = !Array.isArray(row.tagIds) && row.schemaVersion !== 2;
    let ids = list(row.tagIds);
    if (legacy && task && row.category) ids = [tagFor(row.category)];
    if (legacy && !task) {
      const tag = tags.find(t => t.id === row.tagKey);
      const name = row.tagLabel || row.tagKey;
      if (tag) ids = [tag.id];
      else if (name) ids = [tagFor(name)];
    }
    if (!task && row.study) {
      const s = row.study;
      const p = locations.find(x => x.id === s.placeId);
      const venue = row.title.split('@ ')[1];
      row.title = s.topic || row.title;
      row.time = clock(s.start);
      row.endTime = clock(s.end);
      row.placeId = s.placeId || '';
      row.placeName = p ? p.name : (venue || '');
      ids = ids.concat(tagFor('自修'));
      delete row.study;
    }
    delete row.category;
    delete row.tagKey;
    delete row.tagLabel;
    row.schemaVersion = 2;
    row.tagIds = unique(ids.filter(x => tags.some(t => t.id === x)));
    row.contactIds = unique(list(row.contactIds).filter(x => contacts.some(c => c.id === x)));
    if (task) {
      row.steps = list(row.steps).filter(Boolean).map(step => typeof step === 'string' ? { text: step, done: false } : step);
      row.status = row.status || 'todo';
      row.createdAt = row.createdAt || Date.now();
    } else {
      row.urgency = row.urgency || 'medium';
      row.date = row.date || meta.getTodayStr();
      row.time = row.time || '';
      row.done = !!row.done;
    }
    return row;
  }
  const profile = source.profile || {};
  const prefs = source.settings || {};
  return {
    tasks: list(source.tasks).filter(Boolean).map(t => migrate(t,true)),
    schedules: list(source.schedules).filter(Boolean).map(s => migrate(s,false)),
    tags, contacts, places: locations,
    settings: { ...settings, ...prefs, hiddenReminders: list(prefs.hiddenReminders), schemaVersion: 2 },
    stats: { ...base.stats, ...source.stats },
    profile: { ...base.profile, ...profile, blockers: { ...base.profile.blockers, ...profile.blockers },
      logs: list(profile.logs), futureNotes: list(profile.futureNotes) }
  };
}
module.exports = { defaults, normalize, palette, id, seedTags };
