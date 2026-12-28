// 澳门离线示意图，© OpenStreetMap contributors (ODbL)。像素与图钉使用同一 GCJ-02 投影。
const west = 113.515, north = 22.225, ratio = 0.926;
const imageWidth = 2450, imageHeight = 3400, units = 25000;
const maxScale = 18;
function contains({ latitude, longitude }) {
  return longitude >= west && longitude <= west + imageWidth / units &&
    latitude <= north && latitude >= north - imageHeight * ratio / units;
}
const clamp = (n,lo,hi) => Math.max(lo,Math.min(hi,n));
function viewport(width,height,center) {
  const scale = clamp(center.scale,11,maxScale);
  // 全澳到分区平滑放大三倍，再按街道图的倍数缩放，留出图钉的高度。
  const h = height * (scale<13 ? Math.pow(3,(scale-11)/2) : 3*Math.pow(2,scale-13));
  const w = h * imageWidth / imageHeight;
  const px = w * units / imageWidth;
  const left = w <= width ? (width-w)/2 : clamp(width/2-(center.longitude-west)*px,width-w,0);
  const top = clamp(height/2-(north-center.latitude)*px/ratio,height-h,0);
  const tiles = [];
  // 近景仅解码当前窗口需要的分块。
  if (scale>=14) {
    const dx=w/7, dy=h/10;
    for (let i=Math.max(0,Math.floor(-left/dx));i<7 && left+i*dx<width;i++) {
      for (let j=Math.max(0,Math.floor(-top/dy));j<10 && top+j*dy<height;j++) {
        const x=Math.round(left+i*dx), y=Math.round(top+j*dy);
        tiles.push({id:i+'-'+j,x,y,w:Math.round(left+(i+1)*dx)-x,h:Math.round(top+(j+1)*dy)-y});
      }
    }
  }
  return { width,height,w,h,px,left,top,scale,tiles };
}
function coordinate(frame,x,y) {
  return { longitude:west+(x-frame.left)/frame.px, latitude:north-(y-frame.top)*ratio/frame.px };
}
function pan(frame,dx,dy) {
  return coordinate(frame,frame.width/2-dx,frame.height/2-dy);
}
function project(frame,markers) {
  return markers.map(m => {
    const x = frame.left + (m.longitude-west)*frame.px;
    const y = frame.top + (north-m.latitude)*frame.px/ratio;
    const group = m.id>100;
    const label = m.callout && m.callout.content;
    return { id:m.id,x,y,group,label:label || '',icon:m.iconPath, selected:m.zIndex===3,
      color:group ? m.callout.bgColor : '#275F47',
      side:group && frame.scale<13 ? (x<110 || (x<frame.width-110 && y>frame.height*.45 && y<frame.height*.7) ? 'right' : 'left') : 'above',
      shift:clamp(x,88,frame.width-88)-x
    };
  }).filter(m=>m.x>=-8 && m.x<=frame.width+8 && m.y>=-8 && m.y<=frame.height+40);
}
module.exports={viewport,coordinate,pan,project,maxScale,contains};
