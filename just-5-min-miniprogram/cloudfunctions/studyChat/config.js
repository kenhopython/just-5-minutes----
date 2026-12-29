// 在微信云函数「环境变量」填写以下两项，勿把真实密钥提交到仓库或小程序。
module.exports = {
  apiKey: (process.env.GLM_API_KEY || '').trim(),
  url: (process.env.GLM_API_URL || '').trim(), // 完整 HTTPS 对话补全地址，含 /chat/completions
  model: (process.env.GLM_MODEL || 'glm-4.7').trim()
};
