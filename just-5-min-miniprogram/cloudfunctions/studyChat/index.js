const cloud = require('wx-server-sdk');
const config = require('./config');
const { handle } = require('./service');

cloud.init({env:cloud.DYNAMIC_CURRENT_ENV});

exports.main = async event => {
  const { OPENID } = cloud.getWXContext();
  if (!OPENID) return {error:'UNAUTHORIZED'};
  return handle(event,config);
};
