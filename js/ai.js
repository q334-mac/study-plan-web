/* 智能建议：默认用本地规则；配置兼容 OpenAI 的接口后调用大模型 */
(function () {
  var SETTINGS_KEY = 'study.ai.v1'
  var DEFAULT_SETTINGS = {
    enabled: false,
    baseUrl: 'https://api.deepseek.com/v1',
    model: 'deepseek-chat',
    apiKey: ''
  }

  function loadSettings() {
    try {
      var raw = localStorage.getItem(SETTINGS_KEY)
      if (!raw) return Object.assign({}, DEFAULT_SETTINGS)
      return Object.assign({}, DEFAULT_SETTINGS, JSON.parse(raw))
    } catch (e) {
      return Object.assign({}, DEFAULT_SETTINGS)
    }
  }
  function saveSettings(patch) {
    var next = Object.assign({}, loadSettings(), patch)
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(next))
    return next
  }

  function buildPrompt(tasks, sessions, now) {
    var ts = XM.taskStats(tasks, now)
    var ss = XM.sessionStats(sessions, now)
    var lines = []
    lines.push('现在时间：' + new Date(now).toLocaleString('zh-CN'))
    lines.push('任务：共 ' + ts.total + ' 条，已完成 ' + ts.done + ' 条，未完成 ' + ts.pending + ' 条，逾期 ' + ts.overdue.length + ' 条。')
    ts.pendingList.slice(0, 8).forEach(function (t) {
      lines.push('- ' + t.title + '（科目：' + t.subject + '，优先级：' + t.priority +
        (t.dueAt ? '，截止：' + new Date(t.dueAt).toLocaleString('zh-CN') : '') +
        (t.estimateMin ? '，预计 ' + t.estimateMin + ' 分钟' : '') + '）')
    })
    lines.push('今日专注 ' + ss.todayMinutes + ' 分钟，本周 ' + ss.weekMinutes + ' 分钟，连续打卡 ' + ss.streak + ' 天。')
    lines.push('近 7 天每天专注分钟：' + ss.last7.map(function (d) { return d.key + '=' + d.minutes }).join('，'))
    if (ss.subjects.length) {
      lines.push('近 7 天科目分布：' + ss.subjects.map(function (s) { return s.subject + ' ' + s.minutes + ' 分钟' }).join('，'))
    }
    return '你是一个学习计划助手。请根据下面的数据，用 100 字以内的中文给出 1—3 条今天就能执行的学习建议：先处理最紧的任务，再给一条专注时长或休息的建议。只依据数据，不要编造任务，不要分点符号，直接用“1. 2.”分条。\n\n' + lines.join('\n')
  }

  function callLLM(tasks, sessions, settings) {
    if (!settings.apiKey) return Promise.reject(new Error('还没有填写 API Key'))
    var url = settings.baseUrl.replace(/\/+$/, '') + '/chat/completions'
    var now = Date.now()
    return fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + settings.apiKey },
      body: JSON.stringify({
        model: settings.model,
        messages: [{ role: 'user', content: buildPrompt(tasks, sessions, now) }],
        temperature: 0.5
      })
    }).then(function (resp) {
      if (!resp.ok) {
        return resp.text().then(function (t) { throw new Error('接口返回 ' + resp.status + '：' + t.slice(0, 120)) })
      }
      return resp.json()
    }).then(function (data) {
      var content = data && data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content
      if (!content) throw new Error('接口没有返回内容')
      return content.trim()
    })
  }

  function generate(tasks, sessions) {
    var local = XM.suggest(tasks, sessions, Date.now()).join('\n')
    var settings = loadSettings()
    if (!(settings.enabled && settings.apiKey)) {
      return Promise.resolve({ source: 'local', text: local })
    }
    return callLLM(tasks, sessions, settings).then(function (text) {
      return { source: 'llm', text: text }
    }).catch(function (err) {
      return { source: 'local', text: local, note: '大模型调用失败，已改用本地建议：' + err.message }
    })
  }

  window.XAI = {
    SETTINGS_KEY: SETTINGS_KEY,
    loadSettings: loadSettings,
    saveSettings: saveSettings,
    buildPrompt: buildPrompt,
    generate: generate
  }
})()
