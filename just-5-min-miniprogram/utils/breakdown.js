/**
 * 用户主动选择「AI 建议」时生成可编辑的步骤。
 * 策略：预置模板 + 关键词匹配兜底，预留 AI 接口（breakDownWithAI）
 */

// 此配置仅供任务拆步及小贴士使用。GLM 密钥只在 studyChat 云函数中设置。
const AI_CONFIG = {
  enabled: false,
  endpoint: '',
  tipsEndpoint: '',
  apiKey: ''
};

const TEMPLATES = [
  {
    category: '测验',
    keywords: ['测验', '考试', '小测', '期中', '期末', '模拟', '答辩', '考核', '听写', '大测'],
    defaultIfThen: {
      condition: '坐到书桌前',
      action: '翻开重点第1页'
    },
    buildSteps(title) {
      return [
        `打开「${title}」范围或错题本`,
        '先看 2 道最基础的题/概念',
        '合上书默想 1 个关键词'
      ];
    }
  },
  {
    category: '作业',
    keywords: ['作业', '题', '练习', '高数', '线代', '物理', '化学', '数学', '英语', '实验', '代码', '编程', 'ddl', '提交', '卷子'],
    defaultIfThen: {
      condition: '坐到书桌前',
      action: '把作业打开放眼前'
    },
    buildSteps(title) {
      return [
        `把「${title}」文档或题目打开`,
        '只看第 1 题，写下哪怕一个词',
        '先做个粗糙版，卡住标问号'
      ];
    }
  },
  {
    category: '背诵',
    keywords: ['背', '单词', '古诗', '默写', '政治', '概念', '名词', '口语', '课文', '考点'],
    defaultIfThen: {
      condition: '拿起手机前',
      action: '出声读 3 行或 5 个词'
    },
    buildSteps(title) {
      return [
        `翻到「${title}」那一页扫一眼`,
        '挑最短的 5 个词小声读一遍',
        '合上书复述 1 个就算成功'
      ];
    }
  },
  {
    category: '写作',
    keywords: ['论文', '作文', '报告', '总结', '日记', '文案', '大纲', 'ppt', '汇报', '演讲', '笔记'],
    defaultIfThen: {
      condition: '打开电脑后',
      action: '新建文档敲下标题'
    },
    buildSteps(title) {
      return [
        `新建文档，先敲下「${title}」标题`,
        '先写 3 行草稿，暂时不修改',
        '把这 3 行改成 3 个小标题'
      ];
    }
  },
  {
    category: '复习',
    keywords: ['复习', '预习', '考研', '四级', '六级', '看书', '阅读', '网课', '课件', '章节'],
    defaultIfThen: {
      condition: '倒好水坐下',
      action: '只看目录第 1 节'
    },
    buildSteps(title) {
      return [
        `打开「${title}」目录锁定一小块`,
        '快速扫前 2 页，不急着记笔记',
        '写下刚才最有用的 1 个词'
      ];
    }
  }
];

function buildFallbackResult(title) {
  return {
    category: '微启动',
    source: 'template',
    suggestedIfThen: {
      condition: '坐回位置上',
      action: '先准备好工具'
    },
    steps: [
      `把「${title}」需要的东西摆到眼前`,
      '只做最轻的前 10%（建文件/写开头）',
      '先做个 60 分版本，动起来就行'
    ]
  };
}

function breakDownByTemplate(rawTitle) {
  const title = (rawTitle || '').trim();
  if (!title) {
    return buildFallbackResult('这件事');
  }

  const lower = title.toLowerCase();
  for (let i = 0; i < TEMPLATES.length; i++) {
    const tpl = TEMPLATES[i];
    const hit = tpl.keywords.some((kw) => lower.indexOf(kw.toLowerCase()) !== -1);
    if (hit) {
      return {
        category: tpl.category,
        source: 'template',
        suggestedIfThen: tpl.defaultIfThen,
        steps: tpl.buildSteps(title)
      };
    }
  }

  return buildFallbackResult(title);
}

function breakDownWithAI(rawTitle, count=3) {
  const fallback = breakDownByTemplate(rawTitle);
  fallback.steps = fallback.steps.concat(['检查刚完成的部分，圈出疑问','写下下次从哪里继续']).slice(0,count);

  if (!AI_CONFIG.enabled || !AI_CONFIG.endpoint) {
    return Promise.resolve(fallback);
  }

  return new Promise((resolve) => {
    wx.request({
      url: AI_CONFIG.endpoint,
      method: 'POST',
      timeout: 5000,
      header: {
        'content-type': 'application/json',
        Authorization: AI_CONFIG.apiKey ? `Bearer ${AI_CONFIG.apiKey}` : ''
      },
      data: {
        task: rawTitle,
        instruction: '拆成'+count+'个极简微启动步骤，每步不超过16字，第一步30秒内可完成。'
      },
      success(res) {
        const data = res && res.data;
        const steps = data && Array.isArray(data.steps)
          ? data.steps.filter(x => typeof x === 'string' && x.trim()).map(x => x.trim()) : [];
        if (res.statusCode >= 200 && res.statusCode < 300 && steps.length>=count) {
          resolve({
            category: data.category || 'AI 拆步',
            source: 'ai',
            suggestedIfThen: data.suggestedIfThen || fallback.suggestedIfThen,
            steps: steps.slice(0,count)
          });
        } else {
          resolve(fallback);
        }
      },
      fail() {
        resolve(fallback);
      }
    });
  }).catch(() => fallback);
}

module.exports = {
  AI_CONFIG,
  breakDownByTemplate,
  breakDownWithAI
};
