/* 视图与交互：hash 路由 + 模板字符串渲染 */
(function () {
  var app = document.getElementById('app')
  var modalRoot = document.getElementById('modalRoot')
  var toastEl = document.getElementById('toast')
  var ui = { taskFilter: 'all' }
  var timer = null

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
    })
  }
  function $(sel) { return document.querySelector(sel) }
  function $all(sel) { return Array.prototype.slice.call(document.querySelectorAll(sel)) }
  function pad(n) { return (n < 10 ? '0' : '') + n }
  function fmtClock(sec) {
    sec = Math.max(0, Math.round(sec))
    var m = Math.floor(sec / 60), s = sec % 60
    return pad(m) + ':' + pad(s)
  }
  function fmtDate(ts) {
    var d = new Date(ts)
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate())
  }
  function fmtTime(ts) {
    var d = new Date(ts)
    return d.getHours() + ':' + pad(d.getMinutes())
  }
  function toast(msg) {
    toastEl.textContent = msg
    toastEl.classList.add('show')
    clearTimeout(toast._t)
    toast._t = setTimeout(function () { toastEl.classList.remove('show') }, 2200)
  }
  function currentRoute() {
    var h = (location.hash || '#/').replace(/^#/, '') || '/'
    return h.split('?')[0] || '/'
  }
  function go(hash) { location.hash = hash }

  /* ---------------- 弹窗：智能设置 ---------------- */
  function openAiSettings() {
    var s = XAI.loadSettings()
    modalRoot.innerHTML =
      '<div class="modal-mask" id="mask"><div class="modal">' +
      '<h3>智能建议设置</h3>' +
      '<p class="hint">不填 API Key 时，建议只用本地规则生成，数据不出本机。填入兼容 OpenAI 接口的地址与 Key 后，会调用大模型生成建议。</p>' +
      '<label><input type="checkbox" id="aiEnabled" style="width:auto;margin-right:6px"' + (s.enabled ? ' checked' : '') + '> 启用大模型建议</label>' +
      '<label>接口地址（Base URL）</label><input id="aiBase" value="' + esc(s.baseUrl) + '">' +
      '<label>模型名称</label><input id="aiModel" value="' + esc(s.model) + '">' +
      '<label>API Key</label><input id="aiKey" type="password" value="' + esc(s.apiKey) + '" placeholder="留空则只用本地规则">' +
      '<div class="actions"><button class="btn" id="aiSave">保存</button><button class="btn secondary" id="aiCancel">取消</button></div>' +
      '</div></div>'
    $('#aiCancel').onclick = function () { modalRoot.innerHTML = '' }
    $('#mask').onclick = function (e) { if (e.target.id === 'mask') modalRoot.innerHTML = '' }
    $('#aiSave').onclick = function () {
      XAI.saveSettings({
        enabled: $('#aiEnabled').checked,
        baseUrl: $('#aiBase').value.trim() || 'https://api.deepseek.com/v1',
        model: $('#aiModel').value.trim() || 'deepseek-chat',
        apiKey: $('#aiKey').value.trim()
      })
      modalRoot.innerHTML = ''
      toast('设置已保存')
    }
  }

  /* ---------------- 公共头部 ---------------- */
  function header(active) {
    var running = timer
      ? '<span class="pill">' + (timer.running ? '专注中 ' : '暂停 ') + fmtClock(timer.remaining) + '</span>'
      : ''
    var tabs = [
      ['/', '概览', 'overview'],
      ['/tasks', '任务', 'tasks'],
      ['/focus', '专注', 'focus'],
      ['/stats', '统计', 'stats']
    ]
    return '<div class="top">' +
      '<div class="mark">学</div>' +
      '<div><h1>自习计划本</h1><p>学习计划 · 专注打卡 · 数据回顾</p></div>' +
      '<div class="spacer"></div>' + running +
      '<button class="ghost" id="btnAiSet">智能设置</button>' +
      '</div>' +
      '<div class="nav">' + tabs.map(function (t) {
        return '<button data-route="' + t[0] + '" class="' + (active === t[2] ? 'on' : '') + '">' + t[1] + '</button>'
      }).join('') + '</div>'
  }

  function paint(body, active) {
    app.innerHTML = header(active) + body
    $('#btnAiSet').onclick = openAiSettings
    $all('.nav button').forEach(function (b) {
      b.onclick = function () { go('#' + b.dataset.route) }
    })
  }

  /* ---------------- 概览 ---------------- */
  function dueText(t, now) {
    if (!t.dueAt) return ''
    var d = fmtDate(t.dueAt)
    if (!t.done && t.dueAt < now) return '<span class="due overdue">截止 ' + d + ' · 已逾期</span>'
    return '<span class="due">截止 ' + d + '</span>'
  }
  function taskCard(t, now, opts) {
    var pLabel = { low: '低', normal: '中', high: '高' }[t.priority]
    return '<div class="card task' + (t.done ? ' done' : '') + '" data-id="' + esc(t.id) + '">' +
      '<div class="task-main"><div class="task-title">' + esc(t.title) + '</div>' +
      '<div class="task-meta"><span class="tag">' + esc(t.subject) + '</span>' +
      '<span class="prio ' + t.priority + '">' + pLabel + '优先</span>' +
      (t.estimateMin ? '<span class="est">预计 ' + t.estimateMin + ' 分钟</span>' : '') +
      dueText(t, now) + '</div></div>' +
      '<div class="task-ops">' +
      '<button class="btn small ' + (t.done ? 'secondary' : '') + '" data-done="' + (t.done ? '0' : '1') + '">' + (t.done ? '撤销' : '完成') + '</button>' +
      (t.done ? '' : '<button class="btn small secondary" data-focus="1">去专注</button>') +
      '<button class="btn small danger" data-del="1">删除</button>' +
      '</div></div>'
  }

  function renderOverview() {
    var now = Date.now()
    var tasks = XStore.listTasks()
    var sessions = XStore.listSessions()
    var ts = XM.taskStats(tasks, now)
    var ss = XM.sessionStats(sessions, now)
    var local = XM.suggest(tasks, sessions, now)
    var top = ts.pendingList.slice(0, 4)

    var body =
      '<div class="stats-row">' +
      '<div class="card stat"><div class="stat-label">今日专注</div><div class="stat-num">' + ss.todayMinutes + '<small> 分钟</small></div></div>' +
      '<div class="card stat"><div class="stat-label">连续打卡</div><div class="stat-num">' + ss.streak + '<small> 天</small></div></div>' +
      '<div class="card stat"><div class="stat-label">待完成任务</div><div class="stat-num">' + ts.pending + '<small> 条</small></div>' + (ts.overdue.length ? '<div class="stat-sub warn">其中逾期 ' + ts.overdue.length + ' 条</div>' : '') + '</div>' +
      '<div class="card stat"><div class="stat-label">任务完成率</div><div class="stat-num">' + ts.completionRate + '<small> %</small></div></div>' +
      '</div>' +

      '<div class="card ai-card"><h3>🤖 智能建议</h3>' +
      '<div class="ai-text" id="aiText">' + esc(local.join('\n')) + '</div>' +
      '<div class="ai-src" id="aiSrc">' + (XAI.loadSettings().enabled && XAI.loadSettings().apiKey ? '已配置大模型接口，点「生成建议」会调用大模型；失败自动退回本地规则。' : '当前使用本地规则生成（不联网）。可在右上角「智能设置」里填入大模型接口。') + '</div>' +
      '<div class="actions"><button class="btn small secondary" id="btnAi">生成建议</button><button class="btn small secondary" id="btnGoStats">看统计周报</button></div></div>' +

      '<div class="card"><div class="card-head"><div class="li-title">接下来要做（' + ts.pending + '）</div><button class="link" id="btnAllTasks">查看全部 →</button></div>' +
      (top.length ? top.map(function (t) { return taskCard(t, now) }).join('') : '<div class="empty">还没有未完成的任务。去「任务」页加一条吧。</div>') +
      '</div>'

    paint(body, 'overview')

    $('#btnAi').onclick = function () {
      var btn = $('#btnAi')
      btn.disabled = true
      $('#aiText').textContent = '正在生成…'
      XAI.generate(XStore.listTasks(), XStore.listSessions()).then(function (res) {
        $('#aiText').textContent = res.text
        var src = res.source === 'llm' ? '来源：大模型生成（' + XAI.loadSettings().model + '）' : '来源：本地规则分析（不联网）'
        if (res.note) src += ' · ' + res.note
        $('#aiSrc').textContent = src
        btn.disabled = false
      })
    }
    $('#btnGoStats').onclick = function () { go('#/stats') }
    $('#btnAllTasks').onclick = function () { go('#/tasks') }
    bindTaskOps()
  }

  function bindTaskOps() {
    $all('.task').forEach(function (card) {
      var id = card.dataset.id
      var doneBtn = card.querySelector('[data-done]')
      if (doneBtn) doneBtn.onclick = function () {
        var res = XStore.setTaskDone(id, doneBtn.dataset.done === '1')
        if (!res.ok) { toast(res.error); return }
        toast(doneBtn.dataset.done === '1' ? '任务完成' : '已撤销完成')
        render()
      }
      var focusBtn = card.querySelector('[data-focus]')
      if (focusBtn) focusBtn.onclick = function () {
        ui.focusTaskId = id
        go('#/focus')
      }
      var delBtn = card.querySelector('[data-del]')
      if (delBtn) delBtn.onclick = function () {
        if (!confirm('删除这个任务？已有的打卡记录不会删。')) return
        XStore.deleteTask(id)
        ui.focusTaskId = null
        toast('任务已删除')
        render()
      }
    })
  }

  /* ---------------- 任务页 ---------------- */
  function renderTasks() {
    var now = Date.now()
    var all = XStore.listTasks()
    var ts = XM.taskStats(all, now)
    var filter = ui.taskFilter
    var list = all.slice()
    if (filter === 'pending') list = list.filter(function (t) { return !t.done })
    if (filter === 'done') list = list.filter(function (t) { return t.done })
    list.sort(function (a, b) {
      if (a.done !== b.done) return a.done ? 1 : -1
      var da = a.dueAt || Infinity, db = b.dueAt || Infinity
      return da - db || b.createdAt - a.createdAt
    })

    var body =
      '<div class="card">' +
      '<div class="li-title">添加学习任务</div>' +
      '<label><b>任务标题</b>（必填，最多 60 字）</label><input id="tTitle" placeholder="例如：高数第三章习题 1—10">' +
      '<div class="row">' +
      '<div><label>科目</label><input id="tSubject" placeholder="例如：高数"></div>' +
      '<div><label>优先级</label><select id="tPrio"><option value="high">高</option><option value="normal" selected>中</option><option value="low">低</option></select></div>' +
      '</div>' +
      '<div class="row">' +
      '<div><label>截止日期（可选）</label><input id="tDue" type="date"></div>' +
      '<div><label>预计时长（分钟，可选）</label><input id="tEst" type="number" min="5" max="600" placeholder="30"></div>' +
      '</div>' +
      '<div class="err" id="tErr"></div>' +
      '<div class="actions"><button class="btn" id="btnAddTask">添加任务</button><button class="btn secondary" id="btnClearForm">清空</button></div>' +
      '</div>' +

      '<div class="tabs">' +
      '<button class="tab' + (filter === 'all' ? ' on' : '') + '" data-filter="all">全部 ' + all.length + '</button>' +
      '<button class="tab' + (filter === 'pending' ? ' on' : '') + '" data-filter="pending">未完成 ' + ts.pending + '</button>' +
      '<button class="tab' + (filter === 'done' ? ' on' : '') + '" data-filter="done">已完成 ' + ts.done + '</button>' +
      '</div>' +
      '<div>' + (list.length ? list.map(function (t) { return taskCard(t, now) }).join('') :
        '<div class="card empty">' + (filter === 'done' ? '还没有已完成的任务' : '这里还没有任务') + '</div>') + '</div>'

    paint(body, 'tasks')
    $all('.tab').forEach(function (b) {
      b.onclick = function () { ui.taskFilter = b.dataset.filter; renderTasks() }
    })
    $('#btnClearForm').onclick = function () {
      $('#tTitle').value = ''; $('#tSubject').value = ''; $('#tDue').value = ''; $('#tEst').value = ''
      $('#tErr').classList.remove('show')
    }
    $('#btnAddTask').onclick = function () {
      var dueVal = $('#tDue').value
      var dueAt = dueVal ? new Date(dueVal + 'T23:59:00').getTime() : null
      var res = XStore.saveTask({
        title: $('#tTitle').value,
        subject: $('#tSubject').value,
        priority: $('#tPrio').value,
        dueAt: dueAt,
        estimateMin: $('#tEst').value
      })
      if (!res.ok) { var e = $('#tErr'); e.textContent = res.error; e.classList.add('show'); return }
      toast('任务已添加')
      renderTasks()
    }
    bindTaskOps()
  }

  /* ---------------- 专注页 ---------------- */
  var tickHandle = setInterval(function () {
    if (!timer || !timer.running) return
    timer.remaining -= 1
    if (timer.remaining <= 0) {
      finishTimer(false)
      return
    }
    refreshClock()
  }, 1000)

  function refreshClock() {
    if (!timer) return
    var el = document.getElementById('clock')
    if (el) el.textContent = fmtClock(timer.remaining)
    var bar = document.getElementById('clockBar')
    if (bar) bar.style.width = Math.round((1 - timer.remaining / timer.total) * 100) + '%'
    var pauseBtn = document.getElementById('btnPause')
    if (pauseBtn) pauseBtn.textContent = timer.running ? '暂停' : '继续'
    var pill = document.querySelector('.top .pill')
    if (pill) pill.textContent = (timer.running ? '专注中 ' : '暂停 ') + fmtClock(timer.remaining)
  }

  function finishTimer(auto) {
    if (!timer) return
    var seconds = Math.max(1, timer.total - timer.remaining)
    var res = XStore.addSession({ taskId: timer.taskId || null, subject: timer.subject, seconds: seconds, note: auto ? '计时结束自动打卡' : '' })
    var mins = XM.toMinutes(seconds)
    timer = null
    if (res.ok) toast((auto ? '计时结束，已自动打卡 ' : '已结束并打卡 ') + mins + ' 分钟')
    else toast(res.error || '打卡失败')
    if (currentRoute() === '/focus') render()
  }

  function renderFocus() {
    var tasks = XStore.listTasks()
    var pending = tasks.filter(function (t) { return !t.done })
    var sessions = XStore.listSessions()
    var now = Date.now()
    var todayTs = XM.startOfDay(now)
    var todayList = sessions.filter(function (s) { return s.day === todayTs })

    var selected = ui.focusTaskId && pending.some(function (t) { return t.id === ui.focusTaskId }) ? ui.focusTaskId : ''
    var opts = '<option value="">自由自习（不关联任务）</option>' + pending.map(function (t) {
      return '<option value="' + esc(t.id) + '"' + (t.id === selected ? ' selected' : '') + '>' + esc(t.title) + '（' + esc(t.subject) + '）</option>'
    }).join('')

    var timerHtml
    if (timer) {
      timerHtml =
        '<div class="clock-wrap"><div class="clock" id="clock">' + fmtClock(timer.remaining) + '</div>' +
        '<div class="clock-sub">' + esc(timer.subject) + ' · 共 ' + Math.round(timer.total / 60) + ' 分钟</div>' +
        '<div class="progress"><div class="progress-in" id="clockBar" style="width:' + Math.round((1 - timer.remaining / timer.total) * 100) + '%"></div></div>' +
        '<div class="actions center"><button class="btn secondary" id="btnPause">' + (timer.running ? '暂停' : '继续') + '</button>' +
        '<button class="btn" id="btnFinish">结束并打卡</button></div></div>'
    } else {
      timerHtml =
        '<label>要专注的任务</label><select id="focusTask">' + opts + '</select>' +
        '<label>专注时长</label>' +
        '<div class="preset-row"><button class="preset" data-min="25">25 分钟</button><button class="preset" data-min="45">45 分钟</button><button class="preset" data-min="60">60 分钟</button>' +
        '<input id="customMin" type="number" min="1" max="180" placeholder="自定义" style="width:110px"></div>' +
        '<input type="hidden" id="focusMin" value="25">' +
        '<div class="err" id="focusErr"></div>' +
        '<div class="actions"><button class="btn" id="btnStart">开始专注</button></div>' +
        '<div class="hint">计时中切换页面不会停；每完成一段，今天的打卡就多一条。</div>'
    }

    var todayHtml = todayList.length
      ? todayList.map(function (s) {
          var t = s.taskId ? tasks.find(function (x) { return x.id === s.taskId }) : null
          return '<div class="log-item"><div><div class="log-title">' + esc(s.subject) + (t ? ' · ' + esc(t.title) : '') + '</div>' +
            '<div class="log-sub">' + fmtTime(s.createdAt) + ' · ' + XM.toMinutes(s.seconds) + ' 分钟' + (s.note ? ' · ' + esc(s.note) : '') + '</div></div>' +
            '<button class="btn small danger" data-del-session="' + esc(s.id) + '">删除</button></div>'
        }).join('')
      : '<div class="hint">今天还没有打卡记录。</div>'

    var body =
      '<div class="card focus-card"><div class="li-title">专注计时</div>' + timerHtml + '</div>' +
      '<div class="card"><div class="card-head"><div class="li-title">今日打卡（' + todayList.length + '）</div>' +
      '<span class="hint">合计 ' + todayList.reduce(function (a, s) { return a + XM.toMinutes(s.seconds) }, 0) + ' 分钟</span></div>' + todayHtml + '</div>' +
      '<div class="card"><div class="li-title">手动补录一次自习</div>' +
      '<div class="row"><div><label>科目</label><input id="mSubject" placeholder="例如：英语"></div><div><label>时长（分钟，1—300）</label><input id="mMinutes" type="number" min="1" max="300" placeholder="30"></div></div>' +
      '<div class="row"><div><label>日期</label><input id="mDay" type="date" value="' + fmtDate(now) + '"></div><div><label>关联任务（可选）</label><select id="mTask"><option value="">不关联</option>' + pending.map(function (t) {
        return '<option value="' + esc(t.id) + '">' + esc(t.title) + '</option>'
      }).join('') + '</select></div></div>' +
      '<label>备注（可选）</label><input id="mNote" placeholder="例如：图书馆自习">' +
      '<div class="err" id="mErr"></div>' +
      '<div class="actions"><button class="btn secondary" id="btnManual">补记</button></div></div>'

    paint(body, 'focus')

    if (timer) {
      $('#btnPause').onclick = function () { timer.running = !timer.running; refreshClock() }
      $('#btnFinish').onclick = function () { finishTimer(false) }
    } else {
      $all('.preset').forEach(function (b) {
        b.onclick = function () {
          $all('.preset').forEach(function (x) { x.classList.remove('on') })
          b.classList.add('on')
          $('#focusMin').value = b.dataset.min
          $('#customMin').value = ''
        }
      })
      $('#customMin').oninput = function () {
        $all('.preset').forEach(function (x) { x.classList.remove('on') })
        if ($('#customMin').value) $('#focusMin').value = $('#customMin').value
      }
      $('#btnStart').onclick = function () {
        var mins = Number($('#focusMin').value)
        if (!Number.isInteger(mins) || mins < 1 || mins > 180) {
          var e = $('#focusErr'); e.textContent = '时长请填 1—180 之间的整数分钟'; e.classList.add('show'); return
        }
        var taskId = $('#focusTask').value
        var task = taskId ? XStore.getTask(taskId) : null
        timer = { taskId: taskId || null, subject: task ? task.subject : '自习', total: mins * 60, remaining: mins * 60, running: true }
        render()
      }
    }
    $all('[data-del-session]').forEach(function (b) {
      b.onclick = function () {
        if (!confirm('删除这条打卡记录？')) return
        XStore.deleteSession(b.dataset.delSession)
        toast('已删除打卡记录')
        render()
      }
    })
    $('#btnManual').onclick = function () {
      var dayVal = $('#mDay').value
      var dayTs = dayVal ? new Date(dayVal + 'T12:00:00').getTime() : Date.now()
      var res = XStore.addSession({
        taskId: $('#mTask').value || null,
        subject: $('#mSubject').value,
        minutes: $('#mMinutes').value,
        note: $('#mNote').value,
        day: dayTs
      })
      if (!res.ok) { var e = $('#mErr'); e.textContent = res.error; e.classList.add('show'); return }
      toast('已补记 ' + XM.toMinutes(res.session.seconds) + ' 分钟')
      render()
    }
  }

  /* ---------------- 统计页 ---------------- */
  function renderStats() {
    var now = Date.now()
    var tasks = XStore.listTasks()
    var sessions = XStore.listSessions()
    var ss = XM.sessionStats(sessions, now)
    var ts = XM.taskStats(tasks, now)

    var body =
      '<div class="stats-row">' +
      '<div class="card stat"><div class="stat-label">本周专注</div><div class="stat-num">' + ss.weekMinutes + '<small> 分钟</small></div></div>' +
      '<div class="card stat"><div class="stat-label">累计专注</div><div class="stat-num">' + ss.totalMinutes + '<small> 分钟</small></div></div>' +
      '<div class="card stat"><div class="stat-label">打卡天数</div><div class="stat-num">' + ss.dayCount + '<small> 天</small></div></div>' +
      '<div class="card stat"><div class="stat-label">连续打卡</div><div class="stat-num">' + ss.streak + '<small> 天</small></div></div>' +
      '</div>' +
      '<div class="card"><div class="li-title">近 7 天专注分钟</div><div class="hint">柱高按本机记录绘制</div>' +
      '<canvas id="chart7" style="width:100%;height:180px"></canvas></div>' +
      '<div class="card"><div class="li-title">近 7 天科目分布</div>' +
      (ss.subjects.length ? '<div id="subjList">' + ss.subjects.map(function (s) {
        var max = ss.subjects[0].minutes || 1
        return '<div class="subj-row"><div class="subj-name">' + esc(s.subject) + '</div><div class="subj-bar"><div class="subj-in" style="width:' + Math.round((s.minutes / max) * 100) + '%"></div></div><div class="subj-num">' + s.minutes + ' 分钟</div></div>'
      }).join('') + '</div>' : '<div class="hint">近 7 天还没有打卡记录。</div>') +
      '</div>' +
      '<div class="card"><div class="li-title">一周明细</div><div id="weekTable">' +
      ss.last7.slice().reverse().map(function (d) {
        return '<div class="week-row"><span>' + d.key + '</span><span>' + d.minutes + ' 分钟</span></div>'
      }).join('') +
      '</div><div class="hint" style="margin-top:8px">任务完成：' + ts.done + ' / ' + ts.total + '（' + ts.completionRate + '%）</div></div>'

    paint(body, 'stats')
    drawChart(ss.last7)
  }

  function drawChart(last7) {
    var canvas = document.getElementById('chart7')
    if (!canvas) return
    var dpr = window.devicePixelRatio || 1
    var w = canvas.clientWidth || 600, h = 180
    canvas.width = Math.round(w * dpr)
    canvas.height = Math.round(h * dpr)
    var ctx = canvas.getContext('2d')
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, w, h)

    var max = 1
    last7.forEach(function (d) { if (d.minutes > max) max = d.minutes })
    var padL = 34, padR = 8, padT = 16, padB = 26
    var chartW = w - padL - padR, chartH = h - padT - padB
    var barGap = 14
    var barW = (chartW - barGap * (last7.length - 1)) / last7.length

    // 网格与刻度
    ctx.strokeStyle = 'rgba(80,110,100,.15)'
    ctx.fillStyle = 'rgba(70,100,90,.65)'
    ctx.font = '11px "Microsoft YaHei", sans-serif'
    for (var i = 0; i <= 2; i++) {
      var v = Math.round(max * i / 2)
      var y = padT + chartH - (chartH * i / 2)
      ctx.beginPath(); ctx.moveTo(padL, y); ctx.lineTo(w - padR, y); ctx.stroke()
      ctx.fillText(String(v), 4, y + 4)
    }
    // 柱
    last7.forEach(function (d, idx) {
      var x = padL + idx * (barW + barGap)
      var barH = Math.round(chartH * (d.minutes / max))
      var y = padT + chartH - barH
      ctx.fillStyle = '#2f6f6a'
      ctx.beginPath()
      var r = 4
      if (barH > 0) {
        ctx.moveTo(x, y + barH); ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y)
        ctx.lineTo(x + barW - r, y); ctx.quadraticCurveTo(x + barW, y, x + barW, y + r)
        ctx.lineTo(x + barW, y + barH); ctx.closePath(); ctx.fill()
      }
      ctx.fillStyle = 'rgba(70,90,85,.75)'
      ctx.textAlign = 'center'
      ctx.fillText(d.label, x + barW / 2, h - 8)
      ctx.fillStyle = '#2f6f6a'
      if (d.minutes > 0) ctx.fillText(String(d.minutes), x + barW / 2, y - 4)
      ctx.textAlign = 'left'
    })
  }

  /* ---------------- 调试视图 ---------------- */
  function renderDebug() {
    var dump = XStore.dump()
    var body =
      '<div class="page-head"><button class="back" id="btnBack">← 返回</button><h2>本地存储（调试）</h2></div>' +
      '<div class="card"><div class="hint">键名：' + esc(dump.taskKey) + '、' + esc(dump.sessionKey) + '</div>' +
      '<pre class="json">' + esc(JSON.stringify(dump, null, 2)) + '</pre></div>'
    paint(body, '')
    $('#btnBack').onclick = function () { go('#/') }
  }

  function render() {
    var route = currentRoute()
    if (route === '/tasks') renderTasks()
    else if (route === '/focus') renderFocus()
    else if (route === '/stats') renderStats()
    else if (route === '/debug') renderDebug()
    else renderOverview()
  }

  window.addEventListener('hashchange', render)
  if (!location.hash) location.hash = '#/'
  render()
})()
