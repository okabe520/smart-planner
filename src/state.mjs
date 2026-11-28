import Dexie from 'dexie'
import { defaults, loadPlanner, taskFields } from '../lib/legacy-planner.mjs'
import { localZone, dateAt, atClock } from './time.mjs'
import { overlap } from './engine.mjs'

export const id = () => crypto.randomUUID()
const db = new Dexie('smart-planner-pwa')
db.version(1).stores({ snapshots: 'id' })
export const fresh = () => ({
  version: 2, revision: 0, tasks: [], events: [], blocks: [], series: [], exceptions: [],
  rules: { days: defaults.days, zone: localZone(), buffer: defaults.gap,
    week: Array.from({ length: 7 }, () => [[defaults.start, defaults.end]]), exceptions: {} },
  undo: null, archived: [],
})

const assert = (condition, message) => { if (!condition) throw new Error(message) }
const integer = (value, min, max) => Number.isSafeInteger(value) && value >= min && value <= max
const instant = value => integer(value, -144000000000, 144000000000)
const validId = value => typeof value === 'string' && value.trim() && value.length <= 160
const interval = row => validId(row?.id) && instant(row.start) && instant(row.end) && row.start < row.end
const frequencies = ['daily', 'weekday', 'weekly']

function dateString(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const parsed = new Date(value)
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value
}

function shiftsValid(shifts) {
  return Array.isArray(shifts) && shifts.every((shift, index) => Array.isArray(shift) && shift.length === 2 &&
    integer(shift[0], 0, 1439) && integer(shift[1], shift[0] + 1, 1440) &&
    (index === 0 || shifts[index - 1][1] <= shift[0]))
}

export function validate(snapshot, checkUndo = true) {
  assert(snapshot?.version === 2, '无法识别此备份版本')
  assert(integer(snapshot.revision, 0, Number.MAX_SAFE_INTEGER - 1), '数据版本无效')
  const { rules, tasks, events, blocks, series, exceptions, archived } = snapshot
  assert(rules && integer(rules.days, 1, 366) && integer(rules.buffer, 0, 1439), '可用时间设置无效')
  new Intl.DateTimeFormat('zh-CN', { timeZone: rules.zone })
  assert(typeof rules.zone === 'string' && Array.isArray(rules.week) && rules.week.length === 7 &&
    rules.week.every(shiftsValid), '每周可用时段无效或重叠')
  assert(rules.exceptions && typeof rules.exceptions === 'object' && !Array.isArray(rules.exceptions) &&
    Object.entries(rules.exceptions).every(([date, shifts]) => dateString(date) && shiftsValid(shifts)), '特殊日设置无效')
  assert([tasks, events, blocks, series, exceptions, archived].every(Array.isArray), '备份内容不完整')
  for (const records of [tasks, events, blocks, series]) {
    assert(new Set(records.map(row => row?.id)).size === records.length, '备份中有重复编号')
  }
  const ids = new Set(tasks.map(task => task?.id))
  for (const task of [...tasks, ...series]) {
    assert(task && validId(task.id) && integer(task.duration, 1, Number.MAX_SAFE_INTEGER) &&
      integer(task.remaining, 0, task.duration) && typeof task.done === 'boolean' &&
      (task.done ? task.remaining === 0 : task.remaining > 0), '任务时长或状态无效')
    taskFields({ ...task, duration: 1 })
    assert((task.release === null || instant(task.release)) && (task.deadline === null || instant(task.deadline)) &&
      (task.release === null || task.deadline === null || task.release < task.deadline), '任务时间范围无效')
    assert(Array.isArray(task.dependsOn) && task.dependsOn.every(dep => validId(dep) && dep !== task.id) &&
      new Set(task.dependsOn).size === task.dependsOn.length, '任务依赖设置无效')
    assert(task.splitMin === null || integer(task.splitMin, 1, task.duration), '拆分最小时长无效')
  }
  for (const template of series) {
    assert(dateString(template.anchor) && frequencies.includes(template.frequency) &&
      (template.dueClock === null || integer(template.dueClock, 1, 1440)), '周期任务规则无效')
  }
  assert(exceptions.every(validId), '周期任务例外无效')
  for (const event of events) {
    assert(interval(event) && typeof event.busy === 'boolean' && typeof event.name === 'string' && event.name.trim(), '固定日程无效')
  }
  for (const block of blocks) {
    assert(interval(block) && ids.has(block.taskId) && typeof block.locked === 'boolean', '时间块无效或任务不存在')
  }
  if (checkUndo && snapshot.undo !== null) {
    validate({ ...snapshot, blocks: snapshot.undo, undo: null }, false)
  }
  return snapshot
}

export async function read() {
  return validate((await db.snapshots.get('main'))?.data ?? fresh())
}

export async function write(snapshot, expectedRevision) {
  return db.transaction('rw', db.snapshots, async () => {
    const old = await db.snapshots.get('main')
    assert((old?.data.revision ?? 0) === expectedRevision, '另一窗口已更新计划，请刷新后再提交')
    const checked = validate({ ...snapshot, revision: expectedRevision + 1 })
    await db.snapshots.put({ id: 'main', data: checked })
    return checked
  })
}

export function makeTask(input) {
  const fields = taskFields(input)
  return {
    id: input.id || id(), ...fields, remaining: input.remaining ?? fields.duration,
    done: input.done ?? false, release: input.release ?? null, deadline: input.deadline ?? null,
    dependsOn: [...(input.dependsOn ?? [])], splitMin: input.splitMin ?? null,
  }
}

export function decodeBackup(text) {
  const data = JSON.parse(text)
  if (data?.version === 2) return validate(data)
  assert(data?.version === 1 && Array.isArray(data.tasks) && data.settings, '旧版备份须包含任务及设置')
  const { state, warning } = loadPlanner({ getStorageSync: key => key === 'smart-planner.v1' ? data : undefined })
  assert(!warning, warning)
  const next = fresh()
  next.rules.days = state.settings.days
  next.rules.buffer = state.settings.gap
  next.rules.week = next.rules.week.map(() => [[state.settings.start, state.settings.end]])
  next.archived = state.recovery
  next.tasks = state.tasks.map(task => ({
    ...task, remaining: task.done ? 0 : task.duration, release: null, deadline: null, dependsOn: [], splitMin: null,
  }))
  return validate(next)
}

export function readLegacyStorage(storage) {
  const legacy = ['smart-planner.v1', 'tasks'].some(key => storage.getItem('uni-' + key) != null || storage.getItem(key) != null)
  if (!legacy) throw new Error('此站点没有可读取的旧版数据，可从文件导入')
  const result = loadPlanner({
    getStorageSync(key) {
      const raw = storage.getItem('uni-' + key) ?? storage.getItem(key)
      if (raw == null) return undefined
      try {
        const parsed = JSON.parse(raw)
        return parsed?.type === 'object' && 'data' in parsed ? parsed.data : parsed
      } catch { return raw }
    },
  })
  if (result.warning && !result.state.tasks.length) throw new Error(result.warning)
  return decodeBackup(JSON.stringify(result.state))
}

export function occurrences(snapshot, now) {
  const { rules, series, tasks, exceptions } = snapshot
  const today = dateAt(now, rules.zone)
  const known = new Set([...tasks.map(task => task.id), ...exceptions])
  const newTasks = []
  for (const template of series) {
    const anchor = dateAt(atClock(template.anchor, 720, rules.zone), rules.zone)
    for (let offset = 0; offset < rules.days; offset++) {
      const day = today.add({ days: offset })
      const days = anchor.until(day).days
      if (days < 0 || (template.frequency === 'weekly' && days % 7 !== 0) ||
        (template.frequency === 'weekday' && day.dayOfWeek > 5)) continue
      const occurrenceId = template.id + ':' + day.toString()
      if (known.has(occurrenceId)) continue
      const { anchor: _, dueClock, frequency, ...task } = template
      newTasks.push({ ...task, id: occurrenceId, release: atClock(day, 0, rules.zone),
        deadline: dueClock == null ? null : atClock(day, dueClock, rules.zone) })
    }
  }
  return newTasks.length ? { ...snapshot, tasks: [...tasks, ...newTasks] } : snapshot
}

export function moveBlock(snapshot, blockId, start, end, now) {
  const old = snapshot.blocks.find(block => block.id === blockId)
  assert(old, '时间块不存在')
  assert(old.end > now && old.start >= now, '已结束或已开始的时间块不能移动')
  return setBlock(snapshot, old.taskId, blockId, start, end, now)
}

export function setBlock(snapshot, taskId, blockId, start, end, now) {
  const task = snapshot.tasks.find(row => row.id === taskId)
  assert(task && !task.done, '任务不存在或已完成')
  assert(instant(start) && instant(end) && start >= now && end > start, '请选择未来的有效时段')
  const busy = [...snapshot.events.filter(event => event.busy), ...snapshot.blocks.filter(block => block.id !== blockId &&
    !snapshot.tasks.find(task => task.id === block.taskId)?.done)]
  assert(!busy.some(entry => {
    const gap = entry.taskId ? snapshot.rules.buffer : 0
    return overlap({ start, end }, { start: entry.start - gap, end: entry.end + gap })
  }), '时段与现有安排或任务间隔重叠')
  const committed = snapshot.blocks.filter(block => block.taskId === taskId && block.id !== blockId && block.end > now)
  if (!blockId) {
    const left = task.remaining - committed.reduce((total, block) => total + block.end - Math.max(now, block.start), 0)
    const length = end - start
    const validLength = task.splitMin ? length >= task.splitMin && length <= left &&
      (left === length || left - length >= task.splitMin) : committed.length === 0 && length === left
    assert(validLength, '时间块长度须符合剩余用时或拆分规则')
  }
  assert((task.release == null || start >= task.release) && (task.deadline == null || end <= task.deadline), '时段超出最早开始时间或截止时间')
  assert(task.dependsOn.every(dep => {
    if (snapshot.tasks.find(row => row.id === dep)?.done) return true
    const prior = snapshot.blocks.filter(block => block.taskId === dep && block.end <= start && block.end > now)
    const required = snapshot.tasks.find(row => row.id === dep)?.remaining
    return required != null && prior.reduce((total, block) => total + block.end - Math.max(now, block.start), 0) >= required
  }), '请先完成或安排前置任务')
  const next = { id: blockId || id(), taskId, start, end, locked: true }
  const nextBlocks = blockId ? snapshot.blocks.map(block => block.id === blockId ? next : block) : [...snapshot.blocks, next]
  const completion = Math.max(...nextBlocks.filter(block => block.taskId === task.id && block.end > now).map(block => block.end))
  const dependent = snapshot.tasks.some(row => !row.done && row.dependsOn.includes(task.id) &&
    nextBlocks.some(block => block.taskId === row.id && block.start >= now && block.start < completion))
  assert(!dependent, '此时间块会排在已有的后续任务之后，请先调整后续任务')
  return { ...snapshot, undo: snapshot.blocks, blocks: nextBlocks }
}
