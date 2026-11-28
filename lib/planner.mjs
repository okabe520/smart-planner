export const defaults = Object.freeze({ days: 7, start: 480, end: 1080, gap: 10 })
export const keys = Object.freeze({
  state: 'smart-planner.v1',
  backup: 'smart-planner.previous',
  recovery: 'smart-planner.recovery',
})

function integer(value, min, max) {
  if (typeof value === 'string' && /^\d+$/.test(value.trim())) value = Number(value.trim())
  return Number.isSafeInteger(value) && value >= min && value <= max ? value : null
}

function requireInteger(value, min, max, label) {
  const result = integer(value, min, max)
  if (result === null) throw new Error(label)
  return result
}

export function taskFields({ name, duration, priority }) {
  if (typeof name !== 'string' || !name.trim()) throw new Error('请输入任务名称')
  return {
    name: name.trim(),
    duration: requireInteger(duration, 1, 1440, '任务时长须为 1–1440 的整数分钟'),
    priority: requireInteger(priority, 1, 10, '优先级须为 1–10 的整数'),
  }
}

function settingsFields({ days, start, end, gap }) {
  const settings = {
    days: requireInteger(days, 1, 366, '计划天数须为 1–366 的整数'),
    start: requireInteger(start, 0, 1439, '开始时间无效'),
    end: requireInteger(end, 0, 1440, '结束时间无效'),
    gap: requireInteger(gap, 0, 1439, '休息时间须为 0–1439 的整数分钟'),
  }
  if (settings.end <= settings.start) throw new Error('结束时间必须晚于开始时间')
  return settings
}

export function settingsFromForm(form) {
  const clock = (hour, minute, end) => {
    const h = requireInteger(hour, 0, end ? 24 : 23, '小时无效，只有结束时间可使用 24:00')
    const m = requireInteger(minute, 0, 59, '分钟须为 0–59 的整数')
    if (h === 24 && m !== 0) throw new Error('当天最后可选时间为 24:00')
    return h * 60 + m
  }
  return settingsFields({
    days: form.days,
    start: clock(form.startHour, form.startMinute, false),
    end: clock(form.endHour, form.endMinute, true),
    gap: form.breakTime,
  })
}

export function formFromSettings(s) {
  return {
    days: String(s.days),
    startHour: String(Math.floor(s.start / 60)), startMinute: String(s.start % 60).padStart(2, '0'),
    endHour: String(Math.floor(s.end / 60)), endMinute: String(s.end % 60).padStart(2, '0'),
    breakTime: String(s.gap),
  }
}

export function formatTime(minute) {
  return String(Math.floor(minute / 60)).padStart(2, '0') + ':' + String(minute % 60).padStart(2, '0')
}

export function schedule(tasks, settings) {
  const s = settingsFields(settings)
  const pending = tasks.map((task, order) => ({ task, order })).filter(x => !x.task.done)
  pending.sort((a, b) => b.task.priority - a.task.priority || a.order - b.order)
  const days = [], unscheduled = []
  for (const { task } of pending) {
    if (task.duration > s.end - s.start) {
      unscheduled.push({ ...task, reason: '时长超过每日可用时段' })
      continue
    }
    const current = days[days.length - 1]
    const start = current ? current.tasks[current.tasks.length - 1].end + s.gap : s.start
    if (current && start + task.duration <= s.end) {
      current.tasks.push({ ...task, start, end: start + task.duration })
    } else if (days.length < s.days) {
      days.push({ day: days.length + 1, tasks: [{ ...task, start: s.start, end: s.start + task.duration }] })
    } else {
      unscheduled.push({ ...task, reason: '规划期剩余时段不足' })
    }
  }
  return { days, unscheduled, completed: tasks.filter(task => task.done) }
}

function absent(value) {
  return value === '' || value == null
}

function legacySettings(storage) {
  const read = key => storage.getStorageSync(key)
  const clock = (key, end) => {
    const h = integer(read(key + 'Hour'), 0, end ? 24 : 23)
    const m = integer(read(key + 'Minute'), 0, 59)
    if (h !== null && m !== null && (h !== 24 || m === 0)) return h * 60 + m
    return integer(read(key), 0, end ? 1440 : 1439) ?? defaults[key]
  }
  const settings = {
    days: integer(read('days'), 1, 366) ?? defaults.days,
    start: clock('start', false), end: clock('end', true),
    gap: integer(read('breakTime'), 0, 1439) ?? defaults.gap,
  }
  if (settings.end <= settings.start) {
    settings.start = defaults.start
    settings.end = defaults.end
  }
  return settings
}

function normalizeTasks(rows) {
  const tasks = [], recovery = [], seen = new Set()
  rows.forEach((raw, index) => {
    try {
      // Retain old positive integer durations, including tasks too long to fit.
      const fields = taskFields({ ...raw, duration: 1 })
      const duration = requireInteger(raw.duration, 1, Number.MAX_SAFE_INTEGER, '原任务时长无效')
      let id = typeof raw.id === 'string' && raw.id.trim() ? raw.id : 'legacy-' + (index + 1)
      while (seen.has(id)) id += '-duplicate'
      seen.add(id)
      const done = [true, 1, '1', 'true'].includes(raw.done)
      tasks.push({ id, ...fields, duration, done })
    } catch (error) {
      recovery.push({ raw, reason: error.message })
    }
  })
  return { tasks, recovery }
}

function decode(value) {
  if (typeof value === 'string') value = JSON.parse(value)
  if (value?.version !== 1 || !Array.isArray(value.tasks)) throw new Error('计划本数据格式无法识别')
  const parsed = normalizeTasks(value.tasks)
  return {
    version: 1, settings: settingsFields(value.settings),
    tasks: parsed.tasks, nextId: integer(value.nextId, 1, Number.MAX_SAFE_INTEGER) ?? 1, recovery: [...(Array.isArray(value.recovery) ? value.recovery : []), ...parsed.recovery],
  }
}

function inspect(storage) {
  const raw = storage.getStorageSync(keys.state)
  if (!absent(raw)) {
    let envelope = raw
    if (typeof envelope === 'string') {
      try { envelope = JSON.parse(envelope) } catch { /* try the backup */ }
    }
    if (Number.isInteger(envelope?.version) && envelope.version > 1) {
      throw new Error('此计划本数据由较新版本保存，现有数据已保留')
    }
    try {
      return { state: decode(envelope), raw }
    } catch {
      try {
        return { state: decode(storage.getStorageSync(keys.backup)), raw, damaged: true }
      } catch {
        throw new Error('本地计划数据无法读取，原数据已保留')
      }
    }
  }
  const original = storage.getStorageSync('tasks')
  let rows = original
  if (typeof rows === 'string' && rows !== '') {
    try { rows = JSON.parse(rows) } catch { rows = null }
  }
  const { tasks, recovery } = normalizeTasks(Array.isArray(rows) ? rows : [])
  if (!absent(original) && !Array.isArray(rows)) recovery.push({ raw: original, reason: '旧任务列表格式异常' })
  return { state: { version: 1, settings: legacySettings(storage), tasks, recovery }, raw }
}

export function loadPlanner(storage) {
  try {
    const { state, damaged } = inspect(storage)
    return { state, warning: damaged ? '主记录损坏，已读取上一次有效备份' : '' }
  } catch (error) {
    return { state: { version: 1, settings: { ...defaults }, tasks: [], recovery: [] },
      warning: error.message || '读取本地计划失败，原数据已保留' }
  }
}

function change(storage, apply) {
  const { state, damaged, raw } = inspect(storage)
  const updated = apply(state)
  // Verify the complete snapshot before saving. Legacy keys are left intact.
  const checked = decode(updated)
  try {
    if (damaged) {
      const prior = storage.getStorageSync(keys.recovery)
      const history = Array.isArray(prior) ? prior : absent(prior) ? [] : [prior]
      storage.setStorageSync(keys.recovery, [...history, raw])
    }
    storage.setStorageSync(keys.backup, state)
    storage.setStorageSync(keys.state, checked)
  } catch {
    throw new Error('保存本地数据失败，请检查设备存储后重试')
  }
  return checked
}

export function addTask(storage, value) {
  const fields = taskFields(value)
  return change(storage, state => {
    let i = state.nextId || 1
    const ids = new Set(state.tasks.map(task => task.id))
    while (ids.has('task-' + i)) i += 1
    return { ...state, nextId: i + 1, tasks: [...state.tasks, { id: 'task-' + i, ...fields, done: false }] }
  })
}

export function setTaskDone(storage, id, done) {
  return change(storage, state => {
    if (!state.tasks.some(task => task.id === id)) throw new Error('任务已不存在，请刷新后重试')
    return { ...state, tasks: state.tasks.map(task => task.id === id ? { ...task, done } : task) }
  })
}

export function deleteTask(storage, id) {
  return change(storage, state => {
    if (!state.tasks.some(task => task.id === id)) throw new Error('任务已不存在，请刷新后重试')
    return { ...state, tasks: state.tasks.filter(task => task.id !== id) }
  })
}

export function saveSettings(storage, settings) {
  const checked = settingsFields(settings)
  return change(storage, state => ({ ...state, settings: checked }))
}
