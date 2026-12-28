const { distance } = require('../../utils/studyPlanner');
const { areas } = require('../../utils/studyPlaces');

function bounds(points) {
  const x = points.map(p => p.longitude);
  const y = points.map(p => p.latitude);
  const longitude = (Math.min(...x) + Math.max(...x)) / 2;
  const latitude = (Math.min(...y) + Math.max(...y)) / 2;
  return { longitude, latitude, dx: Math.max(...x) - Math.min(...x), dy: Math.max(...y) - Math.min(...y) };
}

// 微信地图的缩放级别每增 1，横纵像素数翻倍。为图钉和气泡留边。
function frame(points, width, height, minScale = 10) {
  const { longitude, latitude, dx, dy } = bounds(points);
  const units = Math.max(dx / Math.max(100, width - 105), dy / 0.926 / Math.max(100, height - 90));
  const scale = Math.max(minScale, units ? Math.min(16, Math.floor(Math.log2(360 / (256 * units)))) : 16);
  return { longitude, latitude: latitude + 17 * 360 * 0.926 / (256 * 2 ** scale), scale };
}

function bubble(content, bgColor) {
  return { content, bgColor, color: '#ffffff', display: 'ALWAYS', padding: 6, borderRadius: 9, fontSize: 12 };
}

function pins(points, scale, chosenId, origin) {
  // 远景按地区合并，近景只合并屏幕上太近的点。点击聚合气泡继续放大。
  const groups = [];
  const radius = 34 * 156543 * 0.926 / (2 ** scale);
  points.slice().sort((a,b) => a.id - b.id).forEach(p => {
    const group = groups.find(g => scale < 13 ? g[0].area === p.area : distance(g[0], p) < radius);
    if (group) group.push(p);
    else groups.push([p]);
  });
  const clusters = {};
  const markers = groups.map(group => {
    const p = group[0];
    const current = group.some(item => item.id === chosenId);
    if (group.length > 1) {
      const id = 100 + p.id;
      clusters[id] = group;
      const { longitude, latitude } = bounds(group);
      const label = scale < 13 ? areas[p.area].replace('澳门', '') + ' · ' : '';
      return { id, longitude, latitude, iconPath: '/assets/study/group.png', width: 15, height: 15,
        callout: bubble(label + group.length + ' 处', current ? '#275F47' : '#3B4B50') };
    }
    const marker = {
      id: p.id, longitude: p.longitude, latitude: p.latitude,
      iconPath: '/assets/study/' + p.category + '.png', width: current ? 34 : 27,
      height: current ? 42 : 34, zIndex: current ? 3 : 1
    };
    if (current) marker.callout = bubble(p.name, '#275F47');
    return marker;
  });
  if (origin) markers.push({ id: 99, latitude: origin.latitude, longitude: origin.longitude,
    iconPath: '/assets/study/origin.png', width: 21, height: 21, anchor: { x: 0.5, y: 0.5 }, zIndex: 2 });
  return { markers, clusters };
}

module.exports = { frame, pins };
