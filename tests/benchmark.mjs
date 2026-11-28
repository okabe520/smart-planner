import assert from 'node:assert/strict'
import loadHighs from 'highs'
import { schedule } from '../lib/legacy-planner.mjs'
import { freeIntervals, overlap, plan, workWindows } from '../src/engine.mjs'
import { fresh, makeTask } from '../src/state.mjs'
import { atClock } from '../src/time.mjs'

const now = atClock('2026-11-30', 0, 'UTC')
const make = (id, duration, priority, options) => makeTask({ id, name: id, duration, priority, ...options })
const goal = task => 20 + task.priority ** 2 + (task.deadline == null ? 0 : 35)
function scenario(days, shifts, tasks, events = [], buffer = 5) {
  return { ...fresh(), tasks, events, rules: { zone: 'UTC', days, week: Array.from({ length: 7 }, () => shifts), exceptions: {}, buffer } }
}
function event(id, start, end) { return { id, name: id, start: now + start, end: now + end, busy: true } }
function check(state, result) {
  const windows = workWindows(state.rules, now)
  const starts = new Map(), ends = new Map(), length = new Map()
  for (const [index, block] of result.blocks.entries()) {
    const task = state.tasks.find(item => item.id === block.taskId)
    assert.ok(windows.some(window => window.start <= block.start && window.end >= block.end))
    assert.ok(!state.events.some(row => row.busy && overlap(row, block)))
    if (index) assert.ok(result.blocks[index - 1].end + state.rules.buffer <= block.start)
    assert.ok(block.start >= (task.release ?? -Infinity) && block.end <= (task.deadline ?? Infinity))
    if (task.splitMin) assert.ok(block.end - block.start >= task.splitMin)
    starts.set(task.id, Math.min(starts.get(task.id) ?? Infinity, block.start))
    ends.set(task.id, Math.max(ends.get(task.id) ?? -Infinity, block.end))
    length.set(task.id, (length.get(task.id) ?? 0) + block.end - block.start)
  }
  for (const task of state.tasks.filter(t => starts.has(t.id))) {
    assert.equal(length.get(task.id), task.remaining)
    for (const dep of task.dependsOn) assert.ok(starts.get(task.id) >= ends.get(dep))
  }
  return state.tasks.filter(t => starts.has(t.id)).reduce((sum, task) => sum + goal(task), 0)
}

function discreteOracle(solver, state) {
  const step = 5
  const slots = workWindows(state.rules, now)
  const rows = [], timeRows = new Map(), choices = [], variables = []
  const big = state.rules.days * 1440 + step
  // With 5-minute inputs, all tasks can be left-shifted to this lattice without harming feasibility.
  for (const [i, task] of state.tasks.entries()) {
    assert.equal(task.remaining % step, 0)
    assert.equal(state.rules.buffer % step, 0)
    assert.equal(task.splitMin, null)
    const free = freeIntervals(slots, state.events, task.release ?? now, task.deadline ?? Infinity, 0)
    const columns = []
    for (const slot of free) {
      assert.equal((slot.start - now) % step, 0)
      assert.equal((slot.end - now) % step, 0)
      for (let start = slot.start; start + task.remaining <= slot.end; start += step) {
        const col = 'x_' + i + '_' + (start - now)
        if (columns.some(row => row.col === col)) continue
        variables.push(col)
        columns.push({ col, start: start - now })
        for (let t = start; t < start + task.remaining + state.rules.buffer; t += step) {
          if (!timeRows.has(t)) timeRows.set(t, [])
          timeRows.get(t).push(col)
        }
      }
    }
    rows.push('y_' + i + (columns.length ? ' - ' + columns.map(row => row.col).join(' - ') : '') + ' = 0')
    choices.push(columns)
  }
  for (const list of timeRows.values()) {
    if (list.length > 1) rows.push(list.join(' + ') + ' <= 1')
  }
  for (const [i, task] of state.tasks.entries()) {
    for (const id of task.dependsOn) {
      const j = state.tasks.findIndex(dep => dep.id === id)
      rows.push('y_' + i + ' - y_' + j + ' <= 0')
      const terms = [
        ...choices[i].filter(row => row.start > 0).map(row => '+ ' + row.start + ' ' + row.col),
        ...choices[j].map(row => '- ' + (row.start + state.tasks[j].remaining) + ' ' + row.col),
      ]
      rows.push(big + ' y_' + i + ' ' + terms.map(term => term.startsWith('+') ? term.replace('+', '-') : term.replace('-', '+')).join(' ') + ' <= ' + big)
    }
  }
  const count = state.tasks.map((_, i) => 'y_' + i)
  const objective = state.tasks.map((task, i) => goal(task) + ' ' + count[i]).join(' + ')
  const model = ['Maximize', objective, 'Subject To', ...rows, 'Binary', ...count, ...variables, 'End'].join('\n')
  const result = solver.solve(model, { output_flag: false, time_limit: 5 })
  assert.equal(result.Status, 'Optimal')
  return Math.round(result.ObjectiveValue)
}

const legacy = scenario(2, [[540, 600]], [make('A', 40, 10), make('B', 45, 8), make('C', 20, 2)], [], 0)
const original = schedule(legacy.tasks, { days: 2, start: 540, end: 600, gap: 0 })
console.log('Legacy gap regression: ' + (3 - original.unscheduled.length) + '/3 -> ' + plan(legacy, now).blocks.length + '/3')
const highs = await loadHighs()
const samples = [
  ['Backfill', legacy],
  ['Availability + precedence', scenario(2, [[540, 670]], [
    make('a', 45, 4), make('b', 20, 10, { dependsOn: ['a'], deadline: now + 670 }),
    make('c', 60, 5, { deadline: now + 1440 + 625 }), make('d', 70, 6), make('e', 25, 9, { release: now + 615 }),
  ], [event('event', 585, 615)])],
  ['Overload + deadlines', scenario(1, [[540, 670]], [
    make('a', 60, 10), make('b', 45, 9, { deadline: now + 600 }), make('c', 35, 8, { deadline: now + 670 }),
    make('d', 70, 5), make('e', 25, 7), make('f', 20, 10, { release: now + 600 }), make('g', 55, 4),
  ], [event('event', 600, 615)])],
]
for (const [name, state] of samples) {
  const result = plan(state, now)
  const score = check(state, result), optimal = discreteOracle(highs, state)
  assert.equal(score, optimal, name + ' disagrees with the exact objective')
  console.log(name + ': local / exact score ' + score + '/' + optimal + '; ' + result.elapsedMs + ' ms')
}

let seed = 0x5e470e7
function sample(max) {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
  return Math.floor(seed / (2 ** 32) * max)
}
const ratios = []
for (let i = 0; i < 18; i++) {
  const tasks = Array.from({ length: 8 }, (_, j) => make('t' + j, 20 + 5 * sample(13), 1 + sample(10), {
    release: sample(3) === 0 ? now + 540 + 5 * sample(16) : null,
    deadline: sample(3) === 0 ? now + 645 + 5 * sample(10) : null,
    dependsOn: j > 0 && sample(5) === 0 ? ['t' + sample(j)] : [],
  }))
  const meetingStart = 565 + 5 * sample(11)
  const input = scenario(1, [[540, 690]], tasks, [event('meeting', meetingStart, meetingStart + 5 * (2 + sample(4)))])
  const optimal = discreteOracle(highs, input)
  const score = check(input, plan(input, now))
  assert.ok(score <= optimal)
  ratios.push(optimal === 0 ? 1 : score / optimal)
}
const exact = ratios.filter(ratio => ratio === 1).length
console.log('Seeded constrained cases: ' + exact + '/' + ratios.length + ' exact matches; mean ' +
  (100 * ratios.reduce((sum, value) => sum + value, 0) / ratios.length).toFixed(2) + '%; minimum ' + (100 * Math.min(...ratios)).toFixed(1) + '%')

for (const count of [30, 60, 100]) {
  const state = scenario(14, [[540, 720], [780, 1020]], Array.from({ length: count }, (_, i) =>
    make('task-' + i, 15 + (i * 17 % 77), 1 + i % 10)))
  const times = []
  for (let repeat = 0; repeat < 10; repeat++) {
    const proposed = plan(state, now)
    const score = check(state, proposed)
    assert.equal(score, state.tasks.reduce((sum, task) => sum + goal(task), 0))
    times.push(proposed.elapsedMs)
  }
  times.sort((a, b) => a - b)
  console.log(count + ' tasks: all assigned; measured median ' + (times[4] + times[5]) / 2 + ' ms; max ' + times.at(-1) + ' ms')
}
