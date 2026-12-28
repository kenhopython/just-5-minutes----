const merchants = require('./merchants');
const { coordinate } = require('./local-map');

// 商户只作为地标。先为地点图钉、名称和缩放控件留出空间。
function labels(chart, pins) {
  if (chart.scale < 13) return [];
  const { width, height, px } = chart;
  const corner = coordinate(chart,0,0);
  const occupied = [[width-65,0,width,117]];
  for (const p of pins) {
    const x = p.x + p.shift;
    occupied.push([p.x-24,p.y-44,p.x+24,p.y+23]);
    if (p.group) occupied.push([p.x-36,p.y-16,p.x+36,p.y+16]);
    else if (p.label) occupied.push([x-88,p.y-75,x+88,p.y-38]);
  }
  const result = [];
  const limit = chart.scale < 15 ? 5 : 10;
  for (let id=0; id<merchants.length && result.length<limit; id++) {
    const [name,kind,lat,lng] = merchants[id];
    const x = Math.round((lng-corner.longitude)*px);
    const y = Math.round((corner.latitude-lat)*px/0.926);
    if (x<9 || x>width-9 || y<16 || y>height-30) continue;
    const label = name.split(/\s+(?=[A-Za-z])/).find(part=>/[\u3400-\u9fff]/.test(part)) || name;
    const w = Math.min(112,23+Math.ceil(label.replace(/[^\x00-\x7f]/g,'aa').length*6.5));
    const left = x+w>width ? x-w+6 : x-6;
    if (occupied.some(([l,t,r,b])=>left<r+5 && left+w>l-5 && y-14<b && y+14>t)) continue;
    occupied.push([left,y-13,left+w,y+13]);
    result.push({id,name,kind,label,left,top:y-11,w,reverse:left<x-6});
  }
  return result;
}
module.exports = { labels };
