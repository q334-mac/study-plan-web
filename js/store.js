/* 本地存储层：localStorage */
(function () {
  var TASK_KEY = 'study.tasks.v1'
  var SESSION_KEY = 'study.sessions.v1'

  function readList(key, normalizer) {
    try {
      var raw = localStorage.getItem(key)
      if (!raw) return []
      var arr = JSON.parse(raw)
      if (!Array.isArray(arr)) return []
      var out = []
      arr.forEach(function (item) {
        var n = normalizer(item)
        if (n) out.push(n)
      })
      return out
    } catch (e) {
      return []
    }
  }
  function writeList(key, list) { localStorage.setItem(key, JSON.stringify(list)) }

  function listTasks() { return readList(TASK_KEY, XM.normalizeTask) }
  function listSessions() { return readList(SESSION_KEY, XM.normalizeSession) }

  function saveTask(input) {
    var now = Date.now()
    var built = XM.buildTask(input, now)
    if (!built.ok) return built
    var list = listTasks()
    list.unshift(built.task)
    writeList(TASK_KEY, list)
    return { ok: true, task: built.task }
  }

  function getTask(id) {
    var list = listTasks()
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i]
    return null
  }

  function setTaskDone(id, done) {
    var list = listTasks()
    var found = false
    list.forEach(function (t) {
      if (t.id === id) {
        t.done = !!done
        t.doneAt = done ? Date.now() : null
        found = true
      }
    })
    if (!found) return { ok: false, error: '这个任务不存在了' }
    writeList(TASK_KEY, list)
    return { ok: true }
  }

  function deleteTask(id) {
    var list = listTasks()
    var next = list.filter(function (t) { return t.id !== id })
    if (next.length === list.length) return { ok: false, error: '这个任务不存在了' }
    writeList(TASK_KEY, next)
    return { ok: true }
  }

  function addSession(input) {
    var now = Date.now()
    var src = Object.assign({}, input)
    if (src.taskId) {
      var t = getTask(src.taskId)
      if (!t) return { ok: false, error: '关联的任务不存在了' }
      if (!XM.trim(src.subject)) src.subject = t.subject
    }
    var built = XM.buildSession(src, now)
    if (!built.ok) return built
    var list = listSessions()
    list.unshift(built.session)
    writeList(SESSION_KEY, list)
    return { ok: true, session: built.session }
  }

  function deleteSession(id) {
    var list = listSessions()
    var next = list.filter(function (s) { return s.id !== id })
    if (next.length === list.length) return { ok: false, error: '这条打卡记录不存在了' }
    writeList(SESSION_KEY, next)
    return { ok: true }
  }

  function dump() {
    return {
      taskKey: TASK_KEY,
      sessionKey: SESSION_KEY,
      tasks: listTasks(),
      sessions: listSessions()
    }
  }

  window.XStore = {
    TASK_KEY: TASK_KEY,
    SESSION_KEY: SESSION_KEY,
    listTasks: listTasks,
    listSessions: listSessions,
    saveTask: saveTask,
    getTask: getTask,
    setTaskDone: setTaskDone,
    deleteTask: deleteTask,
    addSession: addSession,
    deleteSession: deleteSession,
    dump: dump
  }
})()
