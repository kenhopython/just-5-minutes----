/**
 * Firebase 后端接入模块（适配微信小程序原生 wx.request，零 npm 依赖）
 *
 * 使用说明：
 * 1. 在 Firebase 控制台创建项目并启用 Realtime Database（实时数据库）。
 * 2. 将下方的 databaseURL 替换为你的数据库地址，并把 enabled 改为 true。
 * 3. 在微信公众平台 -> 开发管理 -> 服务器域名 -> request合法域名 中添加你的 Firebase 域名
 *    （开发阶段可在微信开发者工具「详情 -> 本地设置」勾选「不校验合法域名」直接调试）。
 *
 * 数据路径结构：
 *   /users/{uid}/schedules.json   日程数据（含日期、标签、紧急度）
 *   /users/{uid}/tasks.json       三态任务清单
 *   /users/{uid}/stats.json       启动与专注统计
 *   /users/{uid}/profile.json     四类卡点画像与留言
 */

const FIREBASE_CONFIG = {
  // 填入你的 Firebase Realtime Database 地址后将 enabled 设为 true 即可自动云同步
  enabled: false,
  databaseURL: 'https://your-project-id-default-rtdb.firebaseio.com',
  // 如数据库开启了规则鉴权，可填入 auth token 或通过自定义登录获取的 idToken
  authToken: ''
};

const UID_STORAGE_KEY = 'just5_device_uid';

/**
 * 获取/生成本机匿名用户 ID（方便免登录区分 Firebase 数据节点）
 */
function getUserId() {
  try {
    let uid = wx.getStorageSync(UID_STORAGE_KEY);
    if (!uid) {
      uid = `u_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
      wx.setStorageSync(UID_STORAGE_KEY, uid);
    }
    return uid;
  } catch (e) {
    return 'u_default';
  }
}

function isEnabled() {
  return (
    !!FIREBASE_CONFIG.enabled &&
    !!FIREBASE_CONFIG.databaseURL &&
    FIREBASE_CONFIG.databaseURL.indexOf('your-project-id') === -1
  );
}

function buildUrl(node) {
  const base = FIREBASE_CONFIG.databaseURL.replace(/\/+$/, '');
  const uid = getUserId();
  const path = node ? `/users/${uid}/${node}.json` : `/users/${uid}.json`;
  const authQuery = FIREBASE_CONFIG.authToken
    ? `?auth=${encodeURIComponent(FIREBASE_CONFIG.authToken)}`
    : '';
  return `${base}${path}${authQuery}`;
}

/**
 * 写入指定节点到 Firebase（离线/未配置时静默跳过，不阻塞本地体验）
 * @param {'schedules'|'tasks'|'stats'|'profile'} node
 * @param {any} data
 */
function pushNode(node, data) {
  if (!isEnabled()) {
    return Promise.resolve({ synced: false, reason: 'disabled' });
  }

  return new Promise((resolve) => {
    wx.request({
      url: buildUrl(node),
      method: 'PUT',
      timeout: 6000,
      header: { 'content-type': 'application/json' },
      data,
      success(res) {
        if (res.statusCode >= 200 && res.statusCode < 300) {
          resolve({ synced: true });
        } else {
          resolve({ synced: false, statusCode: res.statusCode });
        }
      },
      fail(err) {
        resolve({ synced: false, err });
      }
    });
  });
}

/**
 * 从 Firebase 拉取完整用户数据（用于跨设备同步恢复）
 */
function pullAll() {
  if (!isEnabled()) {
    return Promise.resolve(null);
  }

  return new Promise((resolve) => {
    wx.request({
      url: buildUrl(''),
      method: 'GET',
      timeout: 6000,
      success(res) {
        if (res.statusCode >= 200 && res.statusCode < 300 && res.data && typeof res.data === 'object') {
          resolve(res.data);
        } else {
          resolve(null);
        }
      },
      fail() {
        resolve(null);
      }
    });
  });
}

/**
 * 推送全部节点到 Firebase
 */
function pushAll(payload) {
  if (!isEnabled()) {
    return Promise.resolve({ synced: false, reason: 'disabled' });
  }
  return new Promise((resolve) => {
    wx.request({
      url: buildUrl(''),
      method: 'PUT',
      timeout: 8000,
      header: { 'content-type': 'application/json' },
      data: payload,
      success(res) {
        resolve({ synced: res.statusCode >= 200 && res.statusCode < 300 });
      },
      fail(err) {
        resolve({ synced: false, err });
      }
    });
  });
}

module.exports = {
  FIREBASE_CONFIG,
  isEnabled,
  getUserId,
  pushNode,
  pullAll,
  pushAll
};
