import { atClock, dateAt } from './time.mjs'

export const overlap = (a, b) => a.start < b.end && b.start < a.end
const byTime = (a, b) => a.start - b.start || a.end - b.end
const sumTime = blocks => blocks.reduce((total, block) => total + block.end - block.start, 0)

export function conflictsIn(blocks, events, buffer) {
  const conflicts = []
  const future = blocks.slice().sort(byTime)
  const busy = events.filter(event => event.busy).sort(byTime)
  for (const [index, block] of future.entries()) {
    for (const event of busy) {
      if (event.start >= block.end) break
      if (overlap(block, event)) {
        conflicts.push({ blockId: block.id, otherId: event.id, taskId: block.taskId })
      }
    }
    for (let otherIndex = index + 1; otherIndex < future.length; otherIndex++) {
      const other = future[otherIndex]
      if (other.start - buffer >= block.end) break
      if (overlap(block, { start: other.start - buffer, end: other.end + buffer })) {
        conflicts.push({ blockId: block.id, otherId: other.id, taskId: block.taskId, otherTaskId: other.taskId })
      }
    }
  }
  return conflicts
}

export function workWindows(rules, now) {
  const today = dateAt(now, rules.zone)
  const windows = []
  for (let offset = 0; offset < rules.days; offset++) {
    const date = today.add({ days: offset })
    const shifts = rules.exceptions?.[date.toString()] ?? rules.week[date.dayOfWeek - 1]
    for (const [from, to] of shifts) {
      const start = Math.max(now, atClock(date, from, rules.zone))
      const end = atClock(date, to, rules.zone)
      if (start < end) windows.push({ start, end })
    }
  }
  return windows.sort(byTime).reduce((merged, window) => {
    const last = merged.at(-1)
    if (last && last.end >= window.start) last.end = Math.max(last.end, window.end)
    else merged.push(window)
    return merged
  }, [])
}

export function freeIntervals(windows, occupied, earliest, deadline, buffer) {
  const busy = occupied.map(entry => {
    const padding = entry.taskId ? buffer : 0
    return { start: entry.start - padding, end: entry.end + padding }
  }).sort(byTime)
  const result = []
  for (const window of windows) {
    let cursor = Math.max(window.start, earliest)
    const end = Math.min(window.end, deadline)
    if (cursor >= end) continue
    for (const entry of busy) {
      if (entry.end <= cursor) continue
      if (entry.start >= end) break
      if (entry.start > cursor) result.push({ start: cursor, end: entry.start })
      cursor = Math.max(cursor, entry.end)
      if (cursor >= end) break
    }
    if (cursor < end) result.push({ start: cursor, end })
  }
  return result
}

const benefit = task => 20 + task.priority * task.priority + (task.deadline == null ? 0 : 35)

function dependencyOrder(tasks, strategy) {
  const byId = new Map(tasks.map(task => [task.id, task]))
  const cutoff = new Map(tasks.map(task => [task.id, task.deadline ?? Infinity]))
  const cycle = new Set(), visited = new Set(), topological = []
  const path = []
  function visit(id) {
    const index = path.indexOf(id)
    if (index >= 0) {
      path.slice(index).forEach(member => cycle.add(member))
      return
    }
    if (visited.has(id)) return
    path.push(id)
    for (const dep of byId.get(id).dependsOn) {
      if (byId.has(dep)) visit(dep)
    }
    path.pop()
    visited.add(id)
    topological.push(id)
  }
  for (const task of tasks) visit(task.id)
  for (const id of topological.slice().reverse()) {
    const task = byId.get(id)
    if (task.done) continue
    for (const dep of task.dependsOn) {
      if (byId.has(dep)) cutoff.set(dep, Math.min(cutoff.get(dep), cutoff.get(id) - task.remaining))
    }
  }
  const efficiency = task => benefit(task) / Math.sqrt(Math.max(1, task.remaining))
  const ranked = tasks.slice().sort((a, b) => {
    const effort = strategy === 'efficient' ? efficiency(b) - efficiency(a) : 0
    return effort || cutoff.get(a.id) - cutoff.get(b.id) ||
      (strategy === 'compact' ? b.remaining - a.remaining : 0) || b.priority - a.priority || a.id.localeCompare(b.id)
  })
  const ordered = [], emitted = new Set()
  function emit(task) {
    if (emitted.has(task.id)) return
    emitted.add(task.id)
    for (const dep of task.dependsOn) if (byId.has(dep)) emit(byId.get(dep))
    ordered.push(task)
  }
  ranked.forEach(emit)
  return { ordered, cycle, byId }
}

function candidates(task, remaining, intervals, prior, limit, buffer) {
  const options = new Map()
  const add = blocks => {
    const sorted = blocks.slice().sort(byTime)
    if (sorted.some((block, i) => i > 0 && sorted[i - 1].end + buffer > block.start)) return
    options.set(sorted.map(b => b.start + '/' + b.end).join(','), sorted)
  }
  const fits = blocks => blocks.every(block => intervals.some(slot => slot.start <= block.start && slot.end >= block.end))
  if (sumTime(prior) === remaining && fits(prior) && (prior.length <= 1 || task.splitMin && prior.every(block => block.end - block.start >= task.splitMin))) {
    add(prior.map(({ start, end }) => ({ start, end })))
  }
  const fullSlots = intervals.filter(slot => slot.end - slot.start >= remaining)
  const preferred = new Set([
    ...fullSlots.slice(0, limit),
    ...fullSlots.slice().sort((a, b) => (a.end - a.start) - (b.end - b.start) || byTime(a, b)).slice(0, Math.ceil(limit / 2)),
  ])
  for (const slot of preferred) {
    add([{ start: slot.start, end: slot.start + remaining }])
    add([{ start: slot.end - remaining, end: slot.end }])
  }
  if (task.splitMin) {
    const usable = intervals.filter(slot => slot.end - slot.start >= task.splitMin)
    for (const first of usable.slice(0, limit)) {
      const slots = usable.slice(usable.indexOf(first))
      for (const sequence of [slots, slots.slice().sort((a, b) => (b.end - b.start) - (a.end - a.start) || byTime(a, b))]) {
        let left = remaining
        const blocks = []
        for (const slot of sequence) {
          const free = freeIntervals([slot], blocks.map(block => ({ ...block, taskId: task.id })), slot.start, slot.end, buffer)[0]
          if (!free) continue
          let length = Math.min(left, free.end - free.start)
          if (left > length && left - length < task.splitMin) length = left - task.splitMin
          if (length < task.splitMin) continue
          blocks.push({ start: free.start, end: free.start + length })
          left -= length
          if (left === 0) {
            add(blocks)
            break
          }
        }
      }
    }
  }
  return [...options.values()]
}

function compare(a, b, compact = false) {
  return b.value - a.value || a.moved - b.moved || a.fragments - b.fragments ||
    (compact ? a.waste - b.waste : 0) || a.delay - b.delay
}

export function plan(snapshot, now, { width = 12, limit = 5, budgetMs = 650, leadMinutes = 0 } = {}) {
  const started = performance.now()
  const windows = workWindows(snapshot.rules, now).map(slot => ({ ...slot, start: Math.max(slot.start, now + leadMinutes) }))
    .filter(slot => slot.start < slot.end)
  let best = search(snapshot, now, windows, started + budgetMs * .60, width, limit, 'ranked')
  for (const [strategy, share] of [['compact', .86], ['efficient', 1]]) {
    const deadline = started + budgetMs * share
    const canImprove = best.missed.some(item => ['capacity', 'deadline-capacity', 'tradeoff', 'budget'].includes(item.reason))
    if (!canImprove) break
    if (performance.now() >= deadline) continue
    const attempt = search(snapshot, now, windows, deadline, Math.max(1, Math.floor(width / 4)), limit, strategy)
    if (compare(attempt, best) < 0 || (!attempt.timedOut && best.timedOut)) best = attempt
  }
  const { blocks, missed, conflicts, timedOut } = best
  return { blocks, missed, conflicts, timedOut, elapsedMs: Math.round(performance.now() - started) }
}

function search(snapshot, now, windows, deadlineAt, width, limit, strategy) {
  const compact = strategy === 'compact'
  const { ordered, cycle, byId } = dependencyOrder(snapshot.tasks, strategy)
  const history = snapshot.blocks.filter(block => block.end <= now || byId.get(block.taskId)?.done)
  const active = snapshot.blocks.filter(block => block.end > now && !byId.get(block.taskId)?.done)
  const fixed = active.filter(block => block.locked || block.start < now)
  const flexible = active.filter(block => !block.locked && block.start >= now)
  const busy = snapshot.events.filter(event => event.busy).concat(fixed)
  const conflicts = conflictsIn(fixed, snapshot.events, snapshot.rules.buffer)
  const conflictedTasks = new Set(conflicts.flatMap(item => [item.taskId, item.otherTaskId]))
  const base = { blocks: [], ends: new Map(), missed: [], value: 0, moved: 0, fragments: 0, delay: 0, waste: 0 }
  let beam = [base], timedOut = false

  for (const task of ordered) {
    if (task.done) continue
    const saved = flexible.filter(block => block.taskId === task.id)
    const locks = fixed.filter(block => block.taskId === task.id && block.end > now)
    const committed = sumTime(locks.map(block => ({ ...block, start: Math.max(now, block.start) })))
    const remaining = Math.max(0, task.remaining - committed)
    const choices = []
    if (performance.now() > deadlineAt) {
      timedOut = true
      beam[0].missed.push({ id: task.id, reason: 'budget' })
      beam.length = 1
      continue
    }
    for (const state of beam) {
      const pendingDep = task.dependsOn.find(id => !byId.get(id)?.done && !state.ends.has(id))
      const earliest = Math.max(now, task.release ?? now, ...task.dependsOn.map(id => state.ends.get(id) ?? now))
      const deadline = task.deadline ?? Infinity
      const invalidLock = committed > task.remaining || locks.some(block => block.start < (task.release ?? -Infinity) ||
        (task.dependsOn.length && block.start < earliest && block.start >= now) || block.end > deadline)
      const locksConflict = conflictedTasks.has(task.id)
      const blocked = cycle.has(task.id) ? 'cycle' : pendingDep ? 'dependency' :
        (invalidLock || locksConflict) ? 'locked-conflict' : earliest >= deadline ? 'deadline' : null
      const intervals = blocked || !remaining ? [] :
        freeIntervals(windows, busy.concat(state.blocks), earliest, deadline, snapshot.rules.buffer)
      const placements = blocked ? [] : remaining === 0 ? [[]] : candidates(task, remaining, intervals, saved, limit, snapshot.rules.buffer)
      const reason = blocked ?? (Number.isFinite(deadline) ? 'deadline-capacity' : 'capacity')
      if (placements.length === 0 || remaining > 0) {
        choices.push({ ...state, missed: [...state.missed, { id: task.id, reason: placements.length ? 'tradeoff' : reason }],
          moved: state.moved + saved.length })
      }
      for (const placement of placements) {
        const extendsPastLocks = Math.max(earliest, ...locks.map(block => block.end), ...placement.map(block => block.end))
        const ends = new Map(state.ends).set(task.id, extendsPastLocks)
        const added = placement.map(({ start, end }) => {
          const old = saved.find(block => block.start === start && block.end === end)
          return { id: old?.id ?? task.id + '@' + start, taskId: task.id, start, end, locked: false }
        })
        const unchanged = added.filter(block => saved.some(old => old.id === block.id)).length
        const waste = compact ? placement.reduce((sum, block) => {
          const slot = intervals.find(item => item.start <= block.start && item.end >= block.end)
          return sum + slot.end - slot.start - block.end + block.start
        }, 0) : 0
        choices.push({ ...state, blocks: [...state.blocks, ...added], ends,
          value: state.value + benefit(task),
          moved: state.moved + (saved.length ? saved.length + added.length - 2 * unchanged : 0),
          fragments: state.fragments + Math.max(0, placement.length - 1),
          waste: state.waste + waste,
          delay: state.delay + task.priority * ((placement[0]?.start ?? now) - now) })
      }
    }
    beam = choices.sort((a, b) => compare(a, b, compact)).slice(0, width)
  }
  const best = beam[0]
  const blocks = [...history, ...fixed, ...best.blocks].sort(byTime)
  return { ...best, blocks, conflicts, timedOut }
}

export function changedBlocks(before, after) {
  const old = new Set(before.map(block => block.id + '/' + block.start + '/' + block.end))
  const next = new Set(after.map(block => block.id + '/' + block.start + '/' + block.end))
  return {
    added: after.filter(block => !old.has(block.id + '/' + block.start + '/' + block.end)),
    removed: before.filter(block => !next.has(block.id + '/' + block.start + '/' + block.end)),
  }
}
