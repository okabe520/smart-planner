import test from 'node:test'
import assert from 'node:assert/strict'
import { defaults, keys, schedule, taskFields, settingsFromForm, formFromSettings,
  formatTime, loadPlanner, addTask, deleteTask, setTaskDone, saveSettings } from '../lib/planner.mjs'

const settings = (overrides = {}) => ({ days: 1, start: 540, end: 600, gap: 10, ...overrides })
const task = (id, duration, priority = 5, done = false) => ({ id, name: id, duration, priority, done })
const ids = day => day.tasks.map(x => x.id)
const rows = p => p.days.flatMap(day => day.tasks)

function storage(initial = {}) {
  const items = new Map(Object.entries(initial))
  return { items, getStorageSync(key) { return structuredClone(items.get(key)) },
    setStorageSync(key, value) { items.set(key, structuredClone(value)) } }
}

test('one task starts at the work window with no leading break', () => {
  const p = schedule([task('a', 25)], settings())
  assert.deepEqual(rows(p).map(t => [t.start,t.end]), [[540,565]])
})
test('priority is numeric and equal priorities retain creation order', () => {
  const p = schedule([task('low', 10, 2), task('first', 10, 10), task('second', 10, 10)], settings())
  assert.deepEqual(ids(p.days[0]), ['first','second','low'])
})
test('exact end is allowed without an extra break', () => {
  const p = schedule([task('a', 20), task('b', 30)], settings())
  assert.equal(p.days[0].tasks[1].start, 570)
  assert.equal(p.days[0].tasks[1].end, 600)
})
test('overflow moves to next day and does not carry a break', () => {
  const p = schedule([task('a', 51), task('b', 30), task('c', 33)], settings({ days: 3 }))
  assert.deepEqual(p.days.map(day => [day.day,...day.tasks.map(t => t.start)]), [[1,540],[2,540],[3,540]])
})
test('horizon is enforced and remaining tasks are retained', () => {
  const p = schedule([task('a', 40), task('b', 40), task('c', 40)], settings({ days: 2 }))
  assert.equal(p.days.length, 2)
  assert.deepEqual(p.unscheduled.map(t => t.id), ['c'])
  assert.match(p.unscheduled[0].reason, /规划期/)
})
test('oversize task is never split and does not block shorter tasks', () => {
  const p = schedule([task('long', 99, 10), task('short', 20, 2)], settings())
  assert.deepEqual(ids(p.days[0]), ['short'])
  assert.match(p.unscheduled[0].reason, /每日/)
})
test('shorter task can use last remaining interval without making a second day', () => {
  const p = schedule([task('initial', 40, 10), task('large', 11, 9), task('small', 10, 8)], settings())
  assert.deepEqual(ids(p.days[0]), ['initial','small'])
  assert.equal(p.unscheduled[0].id, 'large')
})
test('completed tasks are preserved independently of capacity', () => {
  const p = schedule([task('done', 999, 10, true), task('pending', 60)], settings())
  assert.deepEqual(ids(p.days[0]), ['pending'])
  assert.equal(p.completed[0].id, 'done')
})
test('empty list and empty day horizon display no artificial slots', () => {
  assert.deepEqual(schedule([], settings()), {days: [], unscheduled: [], completed: []})
})
test('midnight endpoint and zero settings values are preserved', () => {
  const s = settingsFromForm({days:'1',startHour:'0',startMinute:'0',endHour:'24',endMinute:'0',breakTime:'0'})
  assert.deepEqual(s, {days:1,start:0,end:1440,gap:0})
  assert.equal(formatTime(rows(schedule([task('day',1440)],s))[0].end), '24:00')
  assert.deepEqual(settingsFromForm(formFromSettings(s)), s)
})
for (const input of [
  {name:' '}, {duration:0}, {duration:1.2}, {duration:Infinity}, {duration:'NaN'}, {duration:1441},
  {priority:0}, {priority:'2.5'}, {priority:11},
]) test('reject invalid task ' + JSON.stringify(input), () => {
  assert.throws(() => taskFields({name:'task',duration:12,priority:5,...input}))
})
for (const input of [
  {days:' '}, {days:'2.5'}, {days:367}, {startHour:24}, {startMinute:60},
  {endHour:24,endMinute:1}, {endHour:0}, {breakTime:-1}, {breakTime:Infinity},
]) test('reject invalid setting ' + JSON.stringify(input), () => {
  assert.throws(() => settingsFromForm({...formFromSettings(defaults),...input}))
})
test('migration preserves absent and repeated IDs, legacy minutes and done status', () => {
  const old = [ {name:' a ',duration:'120',priority:'10',done:true,day:5},
    {id:'same', name:'b',duration:1500,priority:5},
    {id:'same', name:'c',duration:10,priority:5},
    {name:'bad', duration:NaN, priority:5}]
  const store = storage({tasks:old,days:'2',start:0,end:540,breakTime:0})
  const first = loadPlanner(store).state
  assert.deepEqual(first,loadPlanner(store).state)
  assert.equal(first.tasks.length,3)
  assert.equal(new Set(first.tasks.map(t => t.id)).size,3)
  assert.equal(first.tasks[0].name,'a')
  assert.equal(first.tasks[0].done,true)
  assert.equal(first.tasks[0].day,undefined)
  assert.equal(first.recovery.length,1)
  assert.deepEqual(first.settings,{days:2,start:0,end:540,gap:0})
  assert.match(schedule(first.tasks,first.settings).unscheduled[0].reason,/每日/)
  addTask(store,{name:'d',duration:31,priority:10})
  assert.deepEqual(store.items.get('tasks'),old)
  assert.equal(loadPlanner(store).state.tasks.length,4)
})
test('done, deletion, priority and new settings recalculate from one source of truth', () => {
  const store=storage()
  saveSettings(store,settings())
  const a=addTask(store,{name:'a',duration:60,priority:5}).tasks[0]
  const b=addTask(store,{name:'b',duration:60,priority:10}).tasks[1]
  const current=() => { const s=loadPlanner(store).state; return schedule(s.tasks,s.settings) }
  assert.equal(rows(current())[0].id,b.id)
  setTaskDone(store,b.id,true)
  assert.equal(rows(current())[0].id,a.id)
  const c=addTask(store,{name:'c',duration:30,priority:8}).tasks[2]
  assert.equal(current().unscheduled[0].id,a.id)
  deleteTask(store,c.id)
  assert.equal(rows(current())[0].id,a.id)
  saveSettings(store,settings({start:600,end:660}))
  assert.equal(rows(current())[0].start,600)
  const saved=loadPlanner(store).state
  assert.deepEqual(saved.tasks.map(t=>t.done),[false,true])
  const d=addTask(store,{name:'d',duration:12,priority:1}).tasks[2]
  assert.notEqual(d.id,c.id)
})
test('save failure leaves the prior snapshot active', () => {
  const store = storage()
  const before = addTask(store,{name:'a',duration:10,priority:2})
  const write = store.setStorageSync.bind(store)
  store.setStorageSync = (key,value) => {
    if (key === keys.state) throw new Error('disk full')
    write(key,value)
  }
  assert.throws(() => deleteTask(store,before.tasks[0].id),/保存/)
  assert.deepEqual(loadPlanner(store).state,before)
})
test('damaged current snapshot falls back and is archived before repair', () => {
  const store = storage()
  const before = addTask(store,{name:'a',duration:10,priority:2})
  addTask(store,{name:'b',duration:10,priority:7})
  store.items.set(keys.state, '{corrupt')
  assert.deepEqual(loadPlanner(store).state,before)
  assert.match(loadPlanner(store).warning,/备份/)
  addTask(store,{name:'c',duration:10,priority:4})
  assert.deepEqual(store.items.get(keys.recovery),['{corrupt'])
  assert.deepEqual(loadPlanner(store).state.tasks.map(t=>t.name),['a','c'])
})
test('unreadable snapshots are never overwritten by an empty plan', () => {
  const store = storage({[keys.state]:'bad', [keys.backup]:'also bad'})
  assert.match(loadPlanner(store).warning,/无法读取/)
  assert.throws(() => saveSettings(store,defaults),/无法读取/)
  assert.equal(store.items.get(keys.state),'bad')
})
test('old malformed task list is retained as recoverable data', () => {
  const store = storage({tasks:'{bad json'})
  assert.deepEqual(loadPlanner(store).state.recovery,[{raw:'{bad json',reason:'旧任务列表格式异常'}])
  assert.equal(store.items.get('tasks'),'{bad json')
})


test('same-name tasks remain distinct after reordering and deletion', () => {
  const store=storage()
  const first=addTask(store,{name:'same',duration:20,priority:3}).tasks[0]
  const second=addTask(store,{name:'same',duration:10,priority:9}).tasks[1]
  assert.equal(rows(schedule(loadPlanner(store).state.tasks,defaults))[0].id,second.id)
  const changed=setTaskDone(store,second.id,true)
  assert.deepEqual(changed.tasks.map(task=>task.done),[false,true])
  assert.deepEqual(deleteTask(store,first.id).tasks.map(task=>task.id),[second.id])
})


test('a newer saved schema is never overwritten with an old backup', () => {
  const store = storage()
  const previous = addTask(store,{name:'old',duration:20,priority:5})
  const newer = {version:2,tasks:[{name:'future'}]}
  store.items.set(keys.state,newer)
  store.items.set(keys.backup,previous)
  assert.match(loadPlanner(store).warning,/较新版本/)
  assert.throws(() => saveSettings(store,defaults),/较新版本/)
  assert.deepEqual(store.items.get(keys.state),newer)
})
