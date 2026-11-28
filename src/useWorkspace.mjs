import { computed, onMounted, onUnmounted, ref, shallowRef } from 'vue'
import { registerSW } from 'virtual:pwa-register'
import { android, refreshReminders, saveBackup, shareBackup } from './native.mjs'
import { dateLocale, reminderLabels, tr } from './preferences.mjs'
import { changedBlocks, conflictsIn } from './engine.mjs'
import { decodeBackup, fresh, id, makeTask, moveBlock, occurrences, read, readLegacyStorage, setBlock, write } from './state.mjs'
import { atClock, clockMinute, dateAt, fromInput, nowMinute, toDate } from './time.mjs'

export function useWorkspace() {
  const state = shallowRef(fresh()), proposal = shallowRef(null)
  const ready = ref(false), saving = ref(false), calculating = ref(false)
  const error = ref(''), notice = ref(''), online = ref(navigator.onLine), updateReady = ref(false)
  const now = ref(nowMinute()), filter = ref('open'), query = ref('')
  const update = android ? () => {} : registerSW({ onNeedRefresh: () => { updateReady.value = true } })
  const zone = computed(() => state.value.rules.zone)
  const today = computed(() => dateAt(now.value, zone.value).toString())
  const index = computed(() => new Map(state.value.tasks.map(task => [task.id, task])))
  const future = computed(() => state.value.blocks.filter(block => block.end > now.value && !index.value.get(block.taskId)?.done))
  const conflicts = computed(() => conflictsIn(future.value, state.value.events, state.value.rules.buffer))
  const affected = computed(() => new Set(conflicts.value.flatMap(item => [item.taskId, item.otherTaskId])))
  const scheduled = computed(() => {
    const minutes = new Map()
    for (const block of future.value) {
      minutes.set(block.taskId, (minutes.get(block.taskId) ?? 0) + block.end - Math.max(now.value, block.start))
    }
    return new Set(state.value.tasks.filter(task => !affected.value.has(task.id) && (minutes.get(task.id) ?? 0) >= task.remaining)
      .map(task => task.id))
  })
  const planned = computed(() => state.value.tasks.filter(task => !task.done && scheduled.value.has(task.id)).length)
  const pending = computed(() => state.value.tasks.filter(task => !task.done).length - planned.value)
  const shown = computed(() => state.value.tasks.filter(task => task.name.toLocaleLowerCase().includes(query.value.trim().toLocaleLowerCase()) &&
    (filter.value === 'all' || (task.done === (filter.value === 'done') &&
      (filter.value !== 'unscheduled' || !scheduled.value.has(task.id)))))
    .sort((a, b) => Number(a.done) - Number(b.done) || (a.deadline ?? Infinity) - (b.deadline ?? Infinity) || b.priority - a.priority))
  const formatter = computed(() => new Intl.DateTimeFormat(dateLocale.value, {
    month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false, timeZone: zone.value,
  }))
  const formattedDay = computed(() => new Intl.DateTimeFormat(dateLocale.value, {
    weekday: 'long', month: 'long', day: 'numeric', timeZone: zone.value,
  }).format(toDate(now.value)))
  const format = value => formatter.value.format(toDate(value))
  const diff = computed(() => proposal.value ? changedBlocks(state.value.blocks.filter(b => b.end > now.value),
    proposal.value.result.blocks.filter(b => b.end > now.value)) : { added: [], removed: [] })

  let timer, worker, channel
  function fail(problem) { error.value = problem?.message || String(problem) }
  function connectivity() { online.value = navigator.onLine }
  async function load() {
    try {
      state.value = await read()
      ready.value = true
      refreshReminders(state.value, reminderLabels()).catch(fail)
    } catch (problem) { ready.value = false; fail(problem) }
  }
  onMounted(() => {
    load()
    timer = setInterval(() => { now.value = nowMinute() }, 15000)
    for (const name of ['online', 'offline']) window.addEventListener(name, connectivity)
    if (typeof BroadcastChannel !== 'undefined') {
      channel = new BroadcastChannel('smart-planner-updates')
      channel.onmessage = event => {
        if (event.data > state.value.revision) {
          proposal.value = null
          notice.value = '另一窗口更新了计划，请重新打开正在编辑的项目。'
          load()
        }
      }
    }
  })
  onUnmounted(() => {
    clearInterval(timer)
    worker?.terminate()
    channel?.close()
    for (const name of ['online', 'offline']) window.removeEventListener(name, connectivity)
  })
  async function commit(change, message) {
    if (saving.value || !ready.value) return false
    saving.value = true
    error.value = ''
    try {
      state.value = await write(change(state.value), state.value.revision)
      proposal.value = null
      channel?.postMessage(state.value.revision)
      notice.value = message
      refreshReminders(state.value, reminderLabels()).catch(fail)
      return true
    } catch (problem) {
      fail(problem)
      return false
    } finally { saving.value = false }
  }
  function generate(onProposal) {
    if (!ready.value || calculating.value || saving.value) return
    error.value = ''
    try {
      const at = nowMinute(), source = occurrences(state.value, at)
      worker ??= new Worker(new URL('./worker.mjs', import.meta.url), { type: 'module' })
      calculating.value = true
      worker.onerror = event => {
        fail(event.message || '无法启动排程')
        worker.terminate()
        worker = null
        calculating.value = false
      }
      worker.onmessage = ({ data }) => {
        calculating.value = false
        if (data.error) return fail(data.error)
        if (data.revision !== state.value.revision) return fail('数据已更新，请重新生成计划')
        proposal.value = { source, result: data.proposal }
        onProposal()
      }
      worker.postMessage({ snapshot: source, now: at })
    } catch (problem) { fail(problem); calculating.value = false }
  }
  function apply() {
    const next = proposal.value
    if (!next || next.result.timedOut) return
    return commit(current => {
      if (next.source.revision !== current.revision) throw new Error('计划已过期，请重新生成')
      const at = nowMinute()
      const original = new Set(current.blocks.map(block => block.id + '/' + block.start + '/' + block.end))
      if (next.result.blocks.some(block => !block.locked && block.start < at &&
        !original.has(block.id + '/' + block.start + '/' + block.end))) {
        throw new Error('预览中有时间块已经过时，请重新生成')
      }
      return { ...next.source, blocks: next.result.blocks, undo: current.blocks }
    }, '已应用新计划')
  }
  const undo = () => commit(current => ({ ...current, blocks: current.undo, undo: null }), '已还原上一份计划')

  function editTask(fields) {
    return commit(current => {
      const old = current.tasks.find(task => task.id === fields.id)
      if (fields.id && !old) throw new Error('任务已不存在')
      const release = fromInput(fields.release, zone.value), deadline = fromInput(fields.deadline, zone.value)
      const duration = Number(fields.duration)
      const legacyDuration = duration > 1440 && duration === old?.duration
      const task = makeTask({ ...fields, duration: legacyDuration ? 1 : duration, release, deadline,
        splitMin: fields.splitMin === '' ? null : Number(fields.splitMin),
        remaining: old ? old.done ? 0 : Number(fields.remaining) : duration,
      })
      task.duration = duration
      if (fields.frequency) {
        const template = { ...task, anchor: fields.anchor, frequency: fields.frequency,
          dueClock: fields.dueClock ? clockMinute(fields.dueClock) : null, dependsOn: [], release: null, deadline: null }
        return occurrences({ ...current, series: [...current.series, template] }, nowMinute())
      }
      const tasks = old ? current.tasks.map(row => row.id === task.id ? task : row) : [...current.tasks, task]
      const affected = old && (old.remaining !== task.remaining || old.release !== task.release ||
        old.deadline !== task.deadline || old.splitMin !== task.splitMin || old.dependsOn.join() !== task.dependsOn.join())
      const at = nowMinute()
      return { ...current, tasks, undo: null, blocks: affected ? current.blocks.filter(block =>
        block.taskId !== task.id || block.locked || block.start < at) : current.blocks }
    }, fields.id ? '已保存任务' : '已添加任务')
  }
  function toggle(task) {
    return commit(current => ({ ...current, undo: null, tasks: current.tasks.map(row =>
      row.id === task.id ? { ...row, done: !row.done, remaining: row.done ? row.duration : 0 } : row),
      blocks: task.done ? current.blocks.filter(block => block.taskId !== task.id) :
        current.blocks.filter(block => block.taskId !== task.id || block.start < nowMinute()),
    }), task.done ? '任务已恢复到待办' : '任务已完成')
  }
  function removeTask(taskId) {
    return commit(current => {
      if (current.tasks.some(task => task.dependsOn.includes(taskId))) throw new Error('请先移除其他任务对这项任务的依赖')
      const repeating = current.series.some(template => taskId.startsWith(template.id + ':'))
      return { ...current, undo: null, tasks: current.tasks.filter(task => task.id !== taskId),
        blocks: current.blocks.filter(block => block.taskId !== taskId),
        exceptions: repeating ? [...current.exceptions, taskId] : current.exceptions }
    }, '已删除任务')
  }
  function stopRepeat(seriesId) {
    return commit(current => ({ ...current, series: current.series.filter(template => template.id !== seriesId) }),
      '此序列不会再生成新任务。已生成的任务已保留。')
  }
  function saveEvent(fields) {
    return commit(current => {
      const event = { id: fields.id || id(), name: fields.name.trim(), busy: fields.busy,
        start: fromInput(fields.start, zone.value), end: fromInput(fields.end, zone.value) }
      const events = fields.id ? current.events.map(row => row.id === event.id ? event : row) : [...current.events, event]
      return { ...current, events }
    }, '已保存日程，可重新生成计划')
  }
  const removeEvent = eventId => commit(current => ({ ...current, events: current.events.filter(row => row.id !== eventId) }), '已删除日程')
  const move = (blockId, start, end) => commit(current => moveBlock(current, blockId, start, end, nowMinute()), '已移动并锁定时间块')
  const place = (taskId, start, end) => commit(current => setBlock(current, taskId, null, start, end, nowMinute()), '已安排并锁定任务')
  function snooze(taskId) {
    return commit(current => {
      const at = nowMinute()
      const tomorrow = atClock(dateAt(at, current.rules.zone).add({ days: 1 }), 0, current.rules.zone)
      const release = Math.max(tomorrow, current.tasks.find(task => task.id === taskId)?.release ?? tomorrow)
      if (current.blocks.some(block => block.taskId === taskId && block.end > at && block.start < release &&
        (block.locked || block.start < at))) throw new Error('请先解锁或结束这项任务已安排的时间块')
      return { ...current, undo: null, tasks: current.tasks.map(task => task.id === taskId ? { ...task, release } : task),
        blocks: current.blocks.filter(block => block.taskId !== taskId || block.start >= release || block.end <= at) }
    }, '任务已推迟至明天或原先更晚的开始时间')
  }
  const unlock = blockId => commit(current => ({ ...current, undo: current.blocks,
    blocks: current.blocks.map(block => block.id === blockId ? { ...block, locked: false } : block) }), '已解锁时间块')
  function saveSettings(fields) {
    const ranges = text => text.trim() ? text.split(/[,，]/).map(part =>
      part.trim().split(/\s*[-–—]\s*/).map(clockMinute)).sort((a, b) => a[0] - b[0]) : []
    return commit(current => ({ ...current, rules: {
      zone: fields.zone.trim(), days: Number(fields.days), buffer: Number(fields.buffer), week: fields.week.map(ranges),
      exceptions: Object.fromEntries(fields.exceptions.split('\n').filter(line => line.trim()).map(line => {
        const [date, ...times] = line.trim().split(/\s+/)
        return [date, ranges(times.join(' '))]
      })),
    } }), '已保存可用时间')
  }
  async function download(extension, body, mime, share = false) {
    const name = 'smart-planner-' + today.value + '.' + extension
    if (android) {
      try {
        if (share) await shareBackup(name, body, tr('分享或保存文件'))
        else if (await saveBackup(name, body, mime)) notice.value = '已保存导出文件'
      } catch (problem) { fail(problem) }
      return
    }
    const url = URL.createObjectURL(new Blob([body], { type: mime }))
    const link = document.createElement('a')
    link.href = url
    link.download = name
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  const backup = () => download('json', JSON.stringify(state.value, null, 2), 'application/json')
  const shareJson = () => download('json', JSON.stringify(state.value, null, 2), 'application/json', true)
  async function exportICS() {
    try {
      const { exportCalendar } = await import('./calendar.mjs')
      download('ics', exportCalendar(state.value.events, state.value.blocks, state.value.tasks, zone.value), 'text/calendar')
    } catch (problem) { fail(problem) }
  }
  async function inspectFile(mode, file) {
    if (file.size > 20000000) throw new Error('文件最多支持 20 MB')
    const text = await file.text()
    if (mode === 'json') return { kind: 'json', data: decodeBackup(text) }
    const first = atClock(today.value, 0, zone.value)
    const last = atClock(dateAt(first, zone.value).add({ days: Math.max(90, state.value.rules.days) }), 0, zone.value)
    const { readCalendar } = await import('./calendar.mjs')
    const data = readCalendar(text, first, last, zone.value)
    if (!data.length) throw new Error('日期范围内没有可导入的日历事件')
    return { kind: 'ics', data }
  }
  const readOld = () => ({ kind: 'json', data: readLegacyStorage(localStorage) })
  const importData = ({ kind, data }) => commit(current => {
    if (kind === 'json') return data
    const events = new Map(current.events.map(event => [event.id, event]))
    for (const event of data) events.set(event.id, event)
    return { ...current, events: [...events.values()] }
  }, '导入完成')

  return { state, proposal, ready, saving, calculating, error, notice, online, update, updateReady, zone, today,
    index, planned, pending, conflicts, filter, query, shown, now, format, formattedDay, diff, fail, generate, apply, undo,
    editTask, toggle, removeTask, stopRepeat, saveEvent, removeEvent, move, place, snooze, unlock, saveSettings, backup, shareJson, exportICS,
    inspectFile, readOld, importData }
}
