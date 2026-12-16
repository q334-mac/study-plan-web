/* 数据规则：学习计划、专注打卡、统计与本地建议，不依赖 DOM 与存储 */
(function () {
  var TITLE_MAX = 60
  var SUBJECT_MAX = 20
  var NOTE_MAX = 100
  var EST_MIN = 5
  var EST_MAX = 600
  var SESSION_MIN = 1
  var SESSION_MAX = 300
  var DAY = 24 * 3600 * 1000
  var PRIORITIES = ['low', 'normal', 'high']

  function trim(v) { return String(v == null ? '' : v).replace(/^\s+|\s+$/g, '') }
  function pad(n) { return (n < 10 ? '0' : '') + n }
  function dayKey(ts) {
    var d = new Date(ts)
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate())
  }
  function startOfDay(ts) {
    var d = new Date(ts)
    return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
  }
  function toMinutes(seconds) {
    if (!(seconds > 0)) return 0
    return Math.max(1, Math.round(seconds / 60))
  }
  function createId(prefix, now) {
    return prefix + '_' + now.toString(36) + '_' + Math.random().toString(36).slice(2, 8)
  }
  function isValidDateInput(value) {
    if (value === null || value === undefined || value === '') return { ok: true, ts: null }
    var ts = typeof value === 'number' ? value : Number(value)
    if (!Number.isFinite(ts) || ts <= 0) return { ok: false, ts: null }
    return { ok: true, ts: ts }
  }

  function buildTask(input, now) {
    var src = input || {}
    var title = trim(src.title)
    if (!title) return { ok: false, error: '请填写任务标题' }
    if (title.length > TITLE_MAX) return { ok: false, error: '标题最多 60 个字' }
    var subject = trim(src.subject)
    if (subject.length > SUBJECT_MAX) return { ok: false, error: '科目最多 20 个字' }
    var note = trim(src.note)
    if (note.length > NOTE_MAX) return { ok: false, error: '备注最多 100 个字' }

    var due = isValidDateInput(src.dueAt)
    if (!due.ok) return { ok: false, error: '截止日期格式不对' }

    var estimateMin = null
    if (src.estimateMin !== null && src.estimateMin !== undefined && src.estimateMin !== '') {
      estimateMin = Number(src.estimateMin)
      if (!Number.isInteger(estimateMin) || estimateMin < EST_MIN || estimateMin > EST_MAX) {
        return { ok: false, error: '预计时长请填 5—600 之间的整数分钟' }
      }
    }
    var priority = src.priority || 'normal'
    if (PRIORITIES.indexOf(priority) === -1) return { ok: false, error: '优先级不合法' }

    return {
      ok: true,
      task: {
        id: createId('t', now),
        title: title,
        subject: subject || '未分类',
        dueAt: due.ts,
        estimateMin: estimateMin,
        priority: priority,
        note: note,
        done: false,
        createdAt: now,
        doneAt: null
      }
    }
  }

  function normalizeTask(item) {
    if (!item || typeof item !== 'object') return null
    if (typeof item.id !== 'string' || !item.id) return null
    var title = trim(item.title)
    if (!title) return null
    if (title.length > TITLE_MAX) title = title.slice(0, TITLE_MAX)
    var subject = trim(item.subject) || '未分类'
    if (subject.length > SUBJECT_MAX) subject = subject.slice(0, SUBJECT_MAX)
    var note = trim(item.note)
    if (note.length > NOTE_MAX) note = note.slice(0, NOTE_MAX)
    var dueAt = Number(item.dueAt)
    if (!Number.isFinite(dueAt) || dueAt <= 0) dueAt = null
    var estimateMin = Number(item.estimateMin)
    if (!Number.isInteger(estimateMin) || estimateMin < EST_MIN || estimateMin > EST_MAX) estimateMin = null
    var priority = PRIORITIES.indexOf(item.priority) !== -1 ? item.priority : 'normal'
    var done = !!item.done
    return {
      id: item.id,
      title: title,
      subject: subject,
      dueAt: dueAt,
      estimateMin: estimateMin,
      priority: priority,
      note: note,
      done: done,
      createdAt: Number.isFinite(item.createdAt) ? item.createdAt : 0,
      doneAt: done && Number.isFinite(item.doneAt) ? item.doneAt : null
    }
  }

  function buildSession(input, now) {
    var src = input || {}
    var subject = trim(src.subject)
    if (!subject) subject = '自习'
    if (subject.length > SUBJECT_MAX) return { ok: false, error: '科目最多 20 个字' }
    var note = trim(src.note)
    if (note.length > NOTE_MAX) return { ok: false, error: '备注最多 100 个字' }

    var seconds = 0
    if (src.seconds !== undefined && src.seconds !== null && src.seconds !== '') {
      seconds = Math.round(Number(src.seconds))
    } else {
      var minutes = Number(src.minutes)
      if (!Number.isInteger(minutes) || minutes < SESSION_MIN || minutes > SESSION_MAX) {
        return { ok: false, error: '补录时长请填 1—300 之间的整数分钟' }
      }
      seconds = minutes * 60
    }
    if (!Number.isFinite(seconds) || seconds <= 0) return { ok: false, error: '专注时长必须大于 0' }
    if (seconds > SESSION_MAX * 60) return { ok: false, error: '单次专注最长 300 分钟' }

    var dayTs = Number(src.day)
    if (!Number.isFinite(dayTs) || dayTs <= 0) dayTs = now
    dayTs = startOfDay(dayTs)

    return {
      ok: true,
      session: {
        id: createId('s', now),
        taskId: src.taskId ? String(src.taskId) : null,
        subject: subject,
        seconds: seconds,
        note: note,
        day: dayTs,
        createdAt: now
      }
    }
  }

  function normalizeSession(item) {
    if (!item || typeof item !== 'object') return null
    if (typeof item.id !== 'string' || !item.id) return null
    var seconds = Math.round(Number(item.seconds))
    if (!Number.isFinite(seconds) || seconds <= 0) return null
    var dayTs = Number(item.day)
    if (!Number.isFinite(dayTs) || dayTs <= 0) dayTs = Number(item.createdAt)
    if (!Number.isFinite(dayTs) || dayTs <= 0) return null
    var subject = trim(item.subject) || '自习'
    if (subject.length > SUBJECT_MAX) subject = subject.slice(0, SUBJECT_MAX)
    var note = trim(item.note)
    if (note.length > NOTE_MAX) note = note.slice(0, NOTE_MAX)
    return {
      id: item.id,
      taskId: item.taskId ? String(item.taskId) : null,
      subject: subject,
      seconds: seconds,
      note: note,
      day: startOfDay(dayTs),
      createdAt: Number.isFinite(item.createdAt) ? item.createdAt : dayTs
    }
  }

  /* ---------- 任务统计 ---------- */
  function taskStats(tasks, now) {
    var list = (tasks || []).slice()
    var total = list.length
    var done = list.filter(function (t) { return t.done }).length
    var pendingList = list.filter(function (t) { return !t.done })
    var overdue = pendingList.filter(function (t) { return t.dueAt && t.dueAt < now })
    var dueSoon = pendingList.filter(function (t) {
      return t.dueAt && t.dueAt >= now && t.dueAt <= now + 3 * DAY
    })
    pendingList.sort(function (a, b) {
      var da = a.dueAt || Infinity, db = b.dueAt || Infinity
      return da - db || b.createdAt - a.createdAt
    })
    return {
      total: total,
      done: done,
      pending: total - done,
      completionRate: total ? Math.round((done / total) * 100) : 0,
      overdue: overdue,
      dueSoon: dueSoon,
      pendingList: pendingList
    }
  }

  /* ---------- 打卡统计 ---------- */
  function sessionStats(sessions, now) {
    var list = sessions || []
    var todayTs = startOfDay(now)
    var d = new Date(todayTs)
    var dow = (d.getDay() + 6) % 7 // 周一 = 0
    var mondayTs = todayTs - dow * DAY
    var weekStart = startOfDay(mondayTs)
    var weekEnd = weekStart + 7 * DAY

    var todayMinutes = 0
    var weekMinutes = 0
    var totalMinutes = 0
    var days = {}
    list.forEach(function (s) {
      var m = toMinutes(s.seconds)
      totalMinutes += m
      if (s.day === todayTs) todayMinutes += m
      if (s.day >= weekStart && s.day < weekEnd) weekMinutes += m
      days[dayKey(s.day)] = true
    })

    // 连续打卡：今天有记录从今天算，否则从昨天开始算
    var streak = 0
    var cursor = todayTs
    if (!days[dayKey(todayTs)]) cursor = todayTs - DAY
    while (days[dayKey(cursor)]) {
      streak += 1
      cursor -= DAY
    }

    // 近 7 天（含今天）
    var last7 = []
    for (var i = 6; i >= 0; i--) {
      var ts = todayTs - i * DAY
      var mins = 0
      list.forEach(function (s) {
        if (s.day === ts) mins += toMinutes(s.seconds)
      })
      var dd = new Date(ts)
      last7.push({
        key: dayKey(ts),
        label: (dd.getMonth() + 1) + '/' + dd.getDate(),
        seconds: mins * 60,
        minutes: mins
      })
    }

    // 按科目分布（近 7 天）
    var subj7 = {}
    list.forEach(function (s) {
      if (s.day >= todayTs - 6 * DAY && s.day <= todayTs) {
        subj7[s.subject] = (subj7[s.subject] || 0) + toMinutes(s.seconds)
      }
    })
    var subjects = Object.keys(subj7).map(function (k) {
      return { subject: k, seconds: subj7[k] * 60, minutes: subj7[k] }
    }).sort(function (a, b) { return b.seconds - a.seconds })

    return {
      todayMinutes: todayMinutes,
      weekMinutes: weekMinutes,
      totalMinutes: totalMinutes,
      streak: streak,
      last7: last7,
      subjects: subjects,
      dayCount: Object.keys(days).length
    }
  }

  /* ---------- 本地智能建议 ---------- */
  function suggest(tasks, sessions, now) {
    var ts = taskStats(tasks, now)
    var ss = sessionStats(sessions, now)
    var out = []

    if (ts.overdue.length) {
      var od = ts.overdue.slice().sort(function (a, b) { return a.dueAt - b.dueAt })[0]
      out.push('有 ' + ts.overdue.length + ' 个计划已过截止时间，先处理「' + od.title + '」，或者把截止日期改到现实可行的日子。')
    } else if (ts.dueSoon.length) {
      var t = ts.dueSoon.slice().sort(function (a, b) { return a.dueAt - b.dueAt })[0]
      var leftH = Math.max(1, Math.ceil((t.dueAt - now) / 3600000))
      out.push('「' + t.title + '」约 ' + leftH + ' 小时后截止' + (t.estimateMin ? '，预计还要 ' + t.estimateMin + ' 分钟' : '') + '，今天就给它留一段专注时间。')
    } else if (ts.pending === 0 && ts.total > 0) {
      out.push('所有计划都完成了，可以给自己加一个新任务，或者把今天的打卡补满。')
    }

    if (ss.todayMinutes === 0) {
      out.push('今天还没有专注记录，先从 25 分钟开始，完成一段再休息。')
    } else if (ss.todayMinutes < 60) {
      out.push('今天已专注 ' + ss.todayMinutes + ' 分钟，离 60 分钟的小目标还差 ' + (60 - ss.todayMinutes) + ' 分钟。')
    } else {
      out.push('今天已专注 ' + ss.todayMinutes + ' 分钟，达到 60 分钟的小目标了。')
    }

    if (ss.streak > 0) out.push('已连续打卡 ' + ss.streak + ' 天，保持住。')
    if (ss.subjects.length) {
      out.push('近 7 天投入最多的是「' + ss.subjects[0].subject + '」，共 ' + ss.subjects[0].minutes + ' 分钟。')
    }
    if (ts.total === 0) {
      out.push('还没有学习计划，先加一条「明天要做的第一件事」。')
    }
    return out.slice(0, 4)
  }

  window.XM = {
    TITLE_MAX: TITLE_MAX,
    SUBJECT_MAX: SUBJECT_MAX,
    NOTE_MAX: NOTE_MAX,
    PRIORITIES: PRIORITIES,
    trim: trim,
    dayKey: dayKey,
    startOfDay: startOfDay,
    toMinutes: toMinutes,
    buildTask: buildTask,
    normalizeTask: normalizeTask,
    buildSession: buildSession,
    normalizeSession: normalizeSession,
    taskStats: taskStats,
    sessionStats: sessionStats,
    suggest: suggest
  }
})()
