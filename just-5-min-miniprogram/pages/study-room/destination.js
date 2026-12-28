// 原始 WGS84 坐标供外部路线使用。微信地图仍使用场地的 GCJ-02 坐标。
// © OpenStreetMap contributors (ODbL 1.0), see README.
const destinations = {
  1: '22.198451,113.546842', // 中央
  2: '22.201932,113.537653', // 沙梨
  3: '22.192479,113.537618', // 何東
  4: '22.190964,113.534712', // 下環
  5: '22.205924,113.54516', // 紅街
  6: '22.2014,113.54005', // 白鴿
  7: '22.1924,113.54894', // 公園
  8: '22.212084,113.543562', // 青坊
  9: '22.2066,113.55188', // 望廈
  10: '22.216337,113.546314', // 中山
  11: '22.2094,113.55594', // 黑沙
  12: '22.204432,113.567064', // 東啟
  13: '22.158598,113.555004', // 氹仔
  14: '22.128508,113.562234', // 石排
  15: '22.1166,113.55105', // 路環
  16: '22.207776,113.543323', // 筷子
  17: '22.2109,113.5407', // 青洲
  18: '22.198506,113.54178', // 木土
  19: '22.156527,113.559545', // 咖啡
};

function destination(place) {
  const coords = destinations[place.id];
  const query = coords || ('澳门 ' + place.name + ' ' + (place.address || ''));
  return {
    name:place.name, address:place.address || '', latitude:place.latitude, longitude:place.longitude,
    link:'https://www.google.com/maps/dir/?api=1&destination=' + encodeURIComponent(query),
    qr:coords ? '/assets/study/routes/' + place.id + '.png' : ''
  };
}

module.exports = { destination };
