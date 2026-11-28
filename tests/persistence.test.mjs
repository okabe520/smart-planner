import 'fake-indexeddb/auto'
import test from 'node:test'
import assert from 'node:assert/strict'
import { decodeBackup, fresh, makeTask, read, validate, write } from '../src/state.mjs'
import { exportCalendar, readCalendar } from '../src/calendar.mjs'
import { atClock } from '../src/time.mjs'

test('migration retains IDs and completed state and recovers malformed legacy rows', () => {
  const legacy = { version: 1, settings: { days: 4, start: 480, end: 1020, gap: 5 },
    tasks: [{ id: 'old', name: '迁移记录', priority: 3, duration: 1800, done: true }, { name: '' }] }
  const state = decodeBackup(JSON.stringify(legacy))
  assert.equal(state.tasks[0].id, 'old')
  assert.equal(state.tasks[0].remaining, 0)
  assert.equal(state.tasks[0].duration, 1800)
  assert.equal(state.archived.length, 1)
  assert.deepEqual(state.rules.week[0], [[480, 1020]])
})

test('transaction rejects invalid data and concurrent overwrites', async () => {
  const state = fresh()
  state.tasks.push(makeTask({ name: '已保存', duration: 30, priority: 4 }))
  await write(state, 0)
  await assert.rejects(write({ ...state, tasks: [null] }, 1), /无效/)
  await assert.rejects(write(state, 0), /另一窗口/)
  const restored = await read()
  assert.equal(restored.revision, 1)
  assert.equal(restored.tasks[0].name, '已保存')
})

test('rejects corrupted times, missing task references and duplicate identifiers', () => {
  const state = fresh()
  const task = makeTask({ name: '任务', duration: 30, priority: 4 })
  assert.throws(() => validate({ ...state, tasks: [task, task] }), /重复/)
  assert.throws(() => validate({ ...state, blocks: [{ id: 'b', taskId: 'unknown', start: 10, end: 20, locked: false }] }), /不存在/)
  assert.throws(() => decodeBackup('{"version":999}'), /备份/)
})

test('iCalendar recurring events honour exclusion, detached changes, and transparent time', () => {
  const ics = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'BEGIN:VEVENT', 'UID:repeat', 'SUMMARY:Interruption',
    'DTSTART:20261130T150000Z', 'DTEND:20261130T153000Z', 'RRULE:FREQ=DAILY;COUNT=4',
    'EXDATE:20261201T150000Z', 'END:VEVENT', 'BEGIN:VEVENT', 'UID:repeat',
    'RECURRENCE-ID:20261202T150000Z', 'SUMMARY:Moved', 'DTSTART:20261202T160000Z',
    'DTEND:20261202T163000Z', 'TRANSP:TRANSPARENT', 'END:VEVENT', 'END:VCALENDAR',
  ].join('\r\n')
  const from = Date.parse('2026-11-30T00:00:00Z') / 60000
  const rows = readCalendar(ics, from, from + 5 * 1440)
  assert.equal(rows.length, 3)
  assert.equal(rows[1].name, 'Moved')
  assert.equal(rows[1].busy, false)
  assert.equal(rows[1].start, Date.parse('2026-12-02T16:00:00Z') / 60000)
  const restored = readCalendar(exportCalendar(rows, [], []), from, from + 5 * 1440)
  assert.deepEqual(restored.map(({ id, ...row }) => row), rows.map(({ id, ...row }) => row))
})

test('all-day and floating events use the planner zone rather than the machine zone', () => {
  const zone = 'America/Chicago'
  const day = '2026-03-08'
  const from = atClock(day, 0, zone)
  const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'BEGIN:VEVENT', 'UID:a', 'SUMMARY:Date only',
    'DTSTART;VALUE=DATE:20260308', 'DTEND;VALUE=DATE:20260309', 'END:VEVENT', 'BEGIN:VEVENT',
    'UID:b', 'SUMMARY:Floating', 'DTSTART:20260308T100000', 'DTEND:20260308T110000',
    'END:VEVENT', 'END:VCALENDAR'].join('\r\n')
  const events = readCalendar(ics, from, from + 1440, zone)
  assert.ok(events[0].allDay)
  assert.equal(events[0].end - events[0].start, 23 * 60)
  assert.equal(events[1].start, atClock(day, 600, zone))
  const restored = readCalendar(exportCalendar(events, [], [], zone), from, from + 1440, zone)
  assert.ok(restored[0].allDay)
  assert.equal(restored[1].start, events[1].start)
})
