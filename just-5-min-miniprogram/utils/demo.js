const { getTodayStr, addDaysYMD } = require('./meta');
module.exports = data => {
  const now = new Date();
  const today = getTodayStr();
  const tomorrow = addDaysYMD(now, 1);
  data.contacts = [
    { id: 'lin', name: '小林', avatarColor: '#487EAE', openid: '' },
    { id: 'yu', name: '阿雨', avatarColor: '#B45D83', openid: '' }
  ];
  data.tasks = [
    { id: 'a', title: '整理二次函数错题', tagIds: ['review','exam'], contactIds: ['lin'], date: today,
      status: 'started', linkedScheduleId: 'math', startedAt: Date.now(), steps: ['翻开错题本','圈出容易漏的条件','重做一题'] },
    { id: 'b', title: '写英文报告开头', tagIds: ['homework'], date: tomorrow, contactIds: ['lin','yu'] },
    { id: 'c', title: '读一篇短文', tagIds: ['daily'], status: 'done', date: today }
  ];
  data.schedules = [
    { id: 'math', title: '数学测验', tagIds: ['exam'], date: tomorrow, time: '10:00', urgency: 'high',
      placeName: '教学楼 203', linkedTaskId: 'a' },
    { id: 'desk', title: '一起温习数学', tagIds: ['study','review'], contactIds: ['lin'], date: today,
      time: '16:30', endTime: '17:15', placeId: 1, placeName: data.places[0].name },
    { id: 'group', title: '报告讨论', tagIds: ['homework','study'], date: addDaysYMD(now,3),
      time: '18:00', placeId: 13, placeName: '氹仔图书馆', contactIds: ['yu'] }
  ];
  Object.assign(data.stats, { todayStartCount: 1, totalStartCount: 5, completedCount: 1, todayFocusMinutes: 8, focusMinutes: 34 });
  Object.assign(data.profile.blockers, { no_clue: 2, too_hard: 1, perfectionism: 1 });
  data.profile.futureNotes = [{ id: 'n1', content: '从昨天圈起的那道题开始。', taskTitle: '整理二次函数错题' }];
};
