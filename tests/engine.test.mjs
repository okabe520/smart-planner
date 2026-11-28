import test from 'node:test'
import assert from 'node:assert/strict'
import { fresh, makeTask, moveBlock, occurrences } from '../src/state.mjs'
import { atClock } from '../src/time.mjs'
import { changedBlocks, freeIntervals, overlap, plan, workWindows } from '../src/engine.mjs'

const day = '2026-11-30'
const at = (hour, mins = 0, date = day) => atClock(date, hour * 60 + mins, 'UTC')
const now = at(8)
const task = (id, duration, priority, options) => makeTask({ id, name: id, duration, priority, ...options })
const meeting = (id, start, end, busy = true) => ({ id, name: id, start, end, busy })
function setup({ tasks = [], events = [], blocks = [], days = 2, shifts = [[540, 600]], buffer = 0 } = {}) {
  return { ...fresh(), tasks, events, blocks, rules: {
    zone: 'UTC', week: Array.from({ length: 7 }, () => shifts), exceptions: {}, days, buffer,
  } }
}
const ids = result => result.blocks.map(block => block.taskId).sort()
const sameEnd = (block, start, end) => block.start === start && block.end === end

test('fills an earlier gap that the legacy engine abandons', () => {
  const result = plan(setup({ tasks: [task('A', 40, 10), task('B', 45, 8), task('C', 20, 2)] }), now)
  assert.deepEqual(ids(result), ['A', 'B', 'C'])
  assert.equal(result.missed.length, 0)
  assert.equal(result.blocks.find(b => b.taskId === 'C').start, at(9, 40))
})

test('works around busy events, honours earliest start, cutoff, dependency and minimum split', () => {
  const a = task('first', 30, 2)
  const b = task('second', 60, 10, { dependsOn: [a.id], splitMin: 20, deadline: at(11, 55), release: at(9, 20) })
  const input = setup({ tasks: [b, a], days: 1, shifts: [[540, 720]], buffer: 5,
    events: [meeting('meeting', at(10, 15), at(11, 15)), meeting('free', at(9), at(12), false)] })
  const result = plan(input, now)
  assert.equal(result.missed.length, 0)
  const first = result.blocks.find(block => block.taskId === a.id)
  const second = result.blocks.filter(block => block.taskId === b.id)
  assert.equal(second.length, 2)
  assert.equal(second.reduce((sum, block) => sum + block.end - block.start, 0), 60)
  for (const block of second) {
    assert.ok(block.start >= first.end + 5 && block.start >= b.release && block.end <= b.deadline)
    assert.ok(block.end - block.start >= b.splitMin)
    assert.equal(overlap(block, input.events[0]), false)
  }
})

test('split segments leave a break even when two available shifts almost touch', () => {
  const state = setup({ days: 1, shifts: [[540, 565], [567, 600]], buffer: 10,
    tasks: [task('t', 50, 5, { splitMin: 15 })] })
  const result = plan(state, now)
  assert.equal(result.missed.length, 0)
  assert.equal(result.blocks.length, 2)
  assert.ok(result.blocks[0].end + 10 <= result.blocks[1].start)
})

test('a padded late block cannot be skipped because an intervening fixed event starts outside the window', () => {
  assert.deepEqual(freeIntervals([{ start: 0, end: 15 }], [
    { id: 'event', start: 15, end: 17 }, { id: 'task', taskId: 't', start: 18, end: 20 },
  ], 0, Infinity, 5), [{ start: 0, end: 13 }])
})

test('locked conflicts stay visible and do not satisfy a dependent task', () => {
  const lock = { id: 'lock', taskId: 'a', start: at(9), end: at(9, 30), locked: true }
  const state = setup({ tasks: [task('a', 30, 10), task('b', 20, 5, { dependsOn: ['a'] })], blocks: [lock],
    events: [meeting('conflict', at(9, 15), at(9, 35))] })
  const result = plan(state, now)
  assert.deepEqual(result.blocks, [lock])
  assert.deepEqual(result.missed.map(x => x.reason), ['locked-conflict', 'dependency'])
  assert.equal(result.conflicts[0].otherId, 'conflict')
})

test('deadlines and cycles surface reasons without colliding with fixed arrangements', () => {
  const state = setup({ days: 1, tasks: [task('a', 30, 10, { dependsOn: ['b'] }),
    task('b', 30, 3, { dependsOn: ['a'] }), task('late', 30, 5, { deadline: at(7) })] })
  const result = plan(state, now)
  assert.equal(result.blocks.length, 0)
  assert.deepEqual(result.missed.map(x => x.reason).sort(), ['cycle', 'cycle', 'deadline'])
})

test('manual move prevents conflicts and locks the accepted time in subsequent plans', () => {
  const state = setup({ tasks: [task('a', 30, 4)], days: 3, events: [meeting('call', at(9, 30), at(10))] })
  state.blocks = plan(state, now).blocks
  const block = state.blocks[0]
  assert.throws(() => moveBlock(state, block.id, at(9, 20), at(9, 50), now), /重叠/)
  const start = at(9, 20, '2026-12-01'), end = start + 30
  const moved = moveBlock(state, block.id, start, end, now)
  assert.ok(moved.blocks[0].locked && sameEnd(moved.blocks[0], start, end))
  assert.deepEqual(plan(moved, now).blocks, moved.blocks)
  assert.deepEqual(moved.undo, state.blocks)
})

test('a valid saved plan is preferred over gratuitous moves', () => {
  const late = { id: 'manual-choice', taskId: 't', start: at(9, 25), end: at(9, 55), locked: false }
  const state = setup({ tasks: [task('t', 30, 4)], blocks: [late] })
  const replacement = plan(state, now).blocks
  assert.deepEqual(changedBlocks(state.blocks, replacement), { added: [], removed: [] })
})

test('expired and completed calendar entries survive re-planning, while unfinished work rolls forward', () => {
  const early = { id: 'old', taskId: 'replan', start: at(7), end: at(7, 25), locked: true }
  const done = { id: 'done', taskId: 'worked', start: at(6), end: at(6, 20), locked: false }
  const state = setup({ blocks: [early, done], tasks: [task('replan', 25, 3), task('worked', 20, 2, { done: true, remaining: 0 })] })
  const result = plan(state, now)
  assert.equal(result.missed.length, 0)
  assert.equal(result.blocks.length, 3)
  assert.deepEqual(result.blocks.slice(0, 2), [done, early])
  assert.equal(result.blocks.at(-1).start, at(9))
})

test('daily availability uses the selected zone across daylight saving and honors date exceptions', () => {
  const zone = 'America/Chicago'
  const start = atClock('2026-03-07', 0, zone)
  const future = setup({ days: 3, shifts: [[540, 600]] }).rules
  Object.assign(future, { zone, exceptions: { '2026-03-08': [] } })
  const windows = workWindows(future, start)
  assert.equal(windows.length, 2)
  assert.equal(windows[0].start, atClock('2026-03-07', 540, zone))
  assert.equal(windows[1].start - windows[0].start, 47 * 60)
})

test('recurring task occurrences are idempotent and skipped occurrences remain skipped', () => {
  const state = setup({ days: 7 })
  state.series = [{ ...task('work', 30, 4), anchor: day, frequency: 'weekday', dueClock: 600 }]
  state.exceptions = ['work:2026-12-02']
  const one = occurrences(state, now)
  assert.equal(one.tasks.length, 4)
  assert.equal(one.tasks[0].deadline, at(10))
  assert.equal(occurrences(one, now), one)
})

test('large schedules satisfy pairwise hard constraints and preserve total task time', () => {
  const state = setup({ days: 14, shifts: [[540, 720], [780, 1020]], buffer: 5,
    tasks: Array.from({ length: 100 }, (_, i) => task('task-' + i, 15 + (i * 17 % 77), 1 + i % 10)),
  })
  const result = plan(state, now, { budgetMs: 1500 })
  assert.equal(result.missed.length, 0)
  assert.ok(result.elapsedMs < 1500)
  for (const [i, block] of result.blocks.entries()) {
    const a = state.tasks.find(row => row.id === block.taskId)
    assert.equal(block.end - block.start, a.remaining)
    assert.ok(workWindows(state.rules, now).some(shift => shift.start <= block.start && shift.end >= block.end))
    if (i) assert.ok(result.blocks[i - 1].end + state.rules.buffer <= block.start)
  }
})
