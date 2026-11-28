<script setup>
import { computed, nextTick, onMounted, onUnmounted, ref, shallowRef, watch } from 'vue'
import { ArrowDownToLine, ArrowLeft, ArrowRight, ArrowUpFromLine, CalendarDays, Check, CloudOff,
  Clock3, ListTodo, LockKeyhole, Plus, RotateCcw, Settings2, Sparkles, X } from '@lucide/vue'
import WeekCalendar from './WeekCalendar.vue'
import { android, connectAndroidBackButton, remindersEnabled, setReminders } from './native.mjs'
import { locale, theme, tr, reminderLabels } from './preferences.mjs'
import { useWorkspace } from './useWorkspace.mjs'
import { clock, fromInput, nowMinute, toInput } from './time.mjs'

const planner = useWorkspace()
const { state, proposal, ready, saving, calculating, error, notice, online, updateReady, zone, today, index,
  planned, pending, conflicts, filter, query, shown, format, formattedDay, diff } = planner
const { now } = planner
const calendar = ref(), title = ref(''), view = ref('timeGridWeek'), selected = ref('tasks')
const dialog = ref(), mode = ref(''), form = ref({}), fileInput = ref(), fileType = ref('json'), candidate = shallowRef(null)
const media = matchMedia('(max-width: 760px)'), mobile = ref(media.matches)
const weekdays = ['周一', '周二', '周三', '周四', '周五', '周六', '周日']
const repeat = { daily: '每天', weekday: '工作日', weekly: '每周' }
const active = computed(() => proposal.value?.source ?? state.value)
const blocks = computed(() => proposal.value?.result.blocks ?? state.value.blocks)
const conflictIds = computed(() => (proposal.value?.result.conflicts ?? conflicts.value).flatMap(item => [item.blockId, item.otherId]))
const taskBlocks = computed(() => state.value.blocks.filter(block => block.taskId === form.value.id))
const nextTask = computed(() => state.value.blocks.filter(block => block.start >= now.value &&
  block.start <= now.value + 15 && !index.value.get(block.taskId)?.done &&
  !conflictIds.value.includes(block.id)).sort((a, b) => a.start - b.start)[0])
const reasons = {
  cycle: '任务之间存在循环依赖', dependency: '前置任务尚未排好', 'locked-conflict': '锁定块与其他安排或任务约束冲突',
  deadline: '最早可开始时间已超过截止', 'deadline-capacity': '截止前未找到合适时段',
  capacity: '在规划期内未找到合适时段', tradeoff: '本次优先排入其他任务',
  budget: '达到计算时限，此任务未评估',
}
const headings = computed(() => ({
  task: form.value.id ? '编辑任务' : '新建任务', event: form.value.id ? '编辑日程' : '新建固定日程',
  block: '调整时间块', place: '手动安排任务', settings: '可用时间', data: '备份与导入', import: '核对导入内容', delete: '删除任务',
  series: '周期任务',
}))
function resize() {
  mobile.value = media.matches
  calendar.value?.go(mobile.value ? 'listWeek' : 'timeGridWeek')
}
const reminders = ref(remindersEnabled())
let backListener
function onBack(event) {
  if (mode.value) { close(); event.preventDefault() }
  else if (proposal.value) { proposal.value = null; event.preventDefault() }
  else if (mobile.value && selected.value !== 'tasks') { selected.value = 'tasks'; event.preventDefault() }
}
onMounted(async () => {
  media.addEventListener('change', resize)
  window.addEventListener('planner-back', onBack)
  try { backListener = await connectAndroidBackButton() } catch (problem) { planner.fail(problem) }
})
onUnmounted(() => {
  media.removeEventListener('change', resize)
  window.removeEventListener('planner-back', onBack)
  backListener?.remove()
})
async function toggleReminders() {
  try {
    const enable = !reminders.value
    reminders.value = await setReminders(enable, state.value, reminderLabels())
    notice.value = !enable ? '已关闭系统提醒' : reminders.value ? '已开启系统提醒' : '通知权限未开启'
  } catch (problem) { planner.fail(problem) }
}
function todayView() {
  selected.value = 'calendar'
  calendar.value?.go(mobile.value ? 'listDay' : 'timeGridDay')
  calendar.value?.go('today')
}
watch(selected, async () => { await nextTick(); calendar.value?.go('resize') })
watch(state, () => { if (mode.value && !saving.value) close() })
watch(mode, async value => {
  await nextTick()
  if (value && !dialog.value?.open) dialog.value?.showModal()
  if (!value && dialog.value?.open) dialog.value.close()
})

function show(kind, fields = {}) { error.value = ''; form.value = fields; mode.value = kind }
function close() { mode.value = '' }
async function finish(operation) { if (await operation) close() }
function editTask(task = null) {
  show('task', task ? { ...task, release: toInput(task.release, zone.value), deadline: toInput(task.deadline, zone.value),
    splitMin: task.splitMin ?? '', dependsOn: [...task.dependsOn] } :
    { name: '', duration: 30, priority: 5, release: '', deadline: '', splitMin: '', dependsOn: [],
      frequency: '', anchor: today.value, dueClock: '18:00' })
}
function editEvent(start, end, event) {
  const at = start ?? nowMinute() + 30
  show('event', { id: event?.id, name: event?.name ?? '', start: toInput(at, zone.value),
    end: toInput(end ?? at + 30, zone.value), busy: event?.busy ?? true })
}
function editBlock(block) { show('block', { ...block, moveTo: toInput(block.start, zone.value) }) }
function placeBlock(task) {
  const start = Math.max(task.release ?? 0, nowMinute() + 15)
  const future = state.value.blocks.filter(block => block.taskId === task.id && block.end > nowMinute())
  const remaining = task.remaining - future.reduce((sum, block) => sum + block.end - Math.max(block.start, nowMinute()), 0)
  if (remaining <= 0) return planner.fail('任务已排满，可点击现有时间块调整')
  show('place', { taskId: task.id, moveTo: toInput(start, zone.value), duration: remaining, remaining, min: task.splitMin ?? remaining })
}
function placeFromForm() {
  try {
    const { taskId, moveTo, duration } = form.value
    const start = fromInput(moveTo, zone.value)
    if (start == null) throw new Error('请选择开始时间')
    finish(planner.place(taskId, start, start + Number(duration)))
  } catch (problem) { planner.fail(problem) }
}
function openEvent(kind, entry) {
  if (proposal.value) return
  if (kind === 'event') {
    const item = state.value.events.find(event => event.id === entry)
    if (item) editEvent(item.start, item.end, item)
  } else {
    const block = state.value.blocks.find(row => row.id === entry)
    if (block) editBlock(block)
  }
}
function moveFromForm() {
  try {
    const start = fromInput(form.value.moveTo, zone.value)
    if (start == null) throw new Error('请选择开始时间')
    finish(planner.move(form.value.id, start, start + form.value.end - form.value.start))
  } catch (problem) { planner.fail(problem) }
}
function settings() {
  const rules = state.value.rules
  const display = row => row.map(([start, end]) => clock(start) + '–' + clock(end)).join(', ')
  show('settings', { ...rules, week: rules.week.map(display),
    exceptions: Object.entries(rules.exceptions).map(([key, value]) => key + ' ' + display(value)).join('\n') })
}
function browse(type) { fileType.value = type; nextTick(() => fileInput.value?.click()) }
async function fileChosen(event) {
  const file = event.target.files?.[0]
  event.target.value = ''
  if (!file) return
  try { candidate.value = await planner.inspectFile(fileType.value, file); show('import') }
  catch (problem) { planner.fail(problem) }
}
function legacy() {
  try { candidate.value = planner.readOld(); show('import') }
  catch (problem) { planner.fail(problem) }
}
function name(taskId) { return active.value.tasks.find(task => task.id === taskId)?.name ?? index.value.get(taskId)?.name ?? '任务' }
function time(block) { return format(block.start) + ' – ' + format(block.end) }
</script>

<template>
  <div class="shell" :class="{ 'android-shell': android }">
    <header class="topbar">
      <div class="wordmark"><span class="brand-icon"><CalendarDays :size="21" /></span>Smart Planner</div>
      <div class="header-actions">
        <span class="connection"><CloudOff v-if="!online" :size="15" /><i v-else />{{ tr(online ? '数据仅存于本机' : '离线模式') }}</span>
        <button v-if="updateReady" class="button secondary" @click="planner.update(true)">{{ tr('更新应用') }}</button>
        <button class="icon-button" :aria-label="tr('备份与导入')" :title="tr('备份与导入')" @click="show('data')"><ArrowDownToLine :size="19" /></button>
        <button class="icon-button" :aria-label="tr('可用时间设置')" :title="tr('可用时间设置')" @click="settings"><Settings2 :size="20" /></button>
      </div>
    </header>

    <main>
      <section class="hero" aria-labelledby="heading">
        <div><p class="eyebrow">{{ formattedDay }}</p><h1 id="heading">{{ tr('我的计划') }}</h1>
          <div class="metrics"><span><i class="status planned" />{{ tr('{n} 项已排', { n: planned }) }}</span><span><i class="status pending" />{{ tr('{n} 项待排', { n: pending }) }}</span>
            <span><Clock3 :size="14" />{{ tr('未来 {n} 天', { n: state.rules.days }) }}</span></div>
        </div>
        <div class="hero-actions">
          <button class="button secondary" :disabled="!ready" @click="editTask()"><Plus :size="17" />{{ tr('新任务') }}</button>
          <button class="button primary" :disabled="!ready || calculating || saving" @click="planner.generate(() => { selected = 'calendar' })">
            <Sparkles :size="17" />{{ tr(calculating ? '生成中…' : '生成计划') }}</button>
        </div>
      </section>
      <div v-if="error && !mode" class="banner error" role="alert">{{ tr(error) }}<button class="icon-button" :aria-label="tr('关闭错误')" @click="error = ''"><X :size="16" /></button></div>
      <div v-if="notice" class="banner" role="status"><Check :size="17" />{{ tr(notice) }}<button class="icon-button" :aria-label="tr('关闭提示')" @click="notice = ''"><X :size="16" /></button></div>

      <div v-if="nextTask && !proposal" class="banner">
        <Clock3 :size="17" /><button class="text-button" @click="editBlock(nextTask)">
          {{ tr('{start} 开始 · {name}', { start: format(nextTask.start), name: name(nextTask.taskId) }) }}
        </button>
      </div>
      <div v-if="conflicts.length && !proposal" class="banner conflict-banner" role="status">
        {{ tr('当前有 {n} 处日程冲突。可生成计划，或点击标出的时间块手动调整。', { n: conflicts.length }) }}
      </div>

      <section v-if="proposal" class="proposal" :aria-label="tr('排程预览')">
        <div class="proposal-head"><div><h2>{{ tr('排程预览') }}</h2><p>{{ tr('{a} 个新增或移动 · {r} 个移出 · {m} 项待排', { a: diff.added.length, r: diff.removed.length, m: proposal.result.missed.length }) }}</p></div>
          <div class="actions"><button class="button secondary" @click="proposal = null">{{ tr('取消') }}</button>
            <button class="button primary" :disabled="saving || proposal.result.timedOut" @click="planner.apply"><Check :size="17" />{{ tr('应用计划') }}</button></div></div>
        <p v-if="proposal.result.timedOut">{{ tr('已到达计算时限，现有计划已保留。可缩短规划天数后重试。') }}</p>
        <details v-if="diff.added.length || diff.removed.length"><summary>{{ tr('查看时间块变化') }}</summary>
          <ul class="preview-list"><li v-for="block in diff.added" :key="'add-' + block.id">{{ tr('加入') }} {{ name(block.taskId) }} · {{ time(block) }}</li>
            <li v-for="block in diff.removed" :key="'remove-' + block.id">{{ tr('移出') }} {{ name(block.taskId) }} · {{ time(block) }}</li></ul></details>
        <ul v-if="proposal.result.missed.length" class="preview-list"><li v-for="item in proposal.result.missed" :key="item.id">
          {{ name(item.id) }} · {{ tr(reasons[item.reason]) }}</li></ul>
        <p v-if="proposal.result.conflicts.length" class="warning">{{ tr('存在锁定冲突。相关时间块会保留，可取消预览后调整。') }}</p>
      </section>

      <nav class="mobile-tabs" :aria-label="tr('工作区')">
        <button :aria-pressed="selected === 'tasks'" @click="selected = 'tasks'"><ListTodo :size="17" />{{ tr('待办') }}</button>
        <button :aria-pressed="selected === 'calendar'" @click="selected = 'calendar'"><CalendarDays :size="17" />{{ tr('日程') }}</button>
      </nav>

      <div class="workspace">
        <section class="panel task-panel" :class="{ 'mobile-hidden': selected !== 'tasks' }" aria-labelledby="task-title">
          <div class="panel-heading"><h2 id="task-title">{{ tr('任务') }}</h2><div class="actions">
            <button v-if="state.series.length" class="button secondary compact" @click="show('series')">{{ tr('周期') }}</button>
            <button class="icon-button add" :aria-label="tr('添加任务')" :disabled="!ready" @click="editTask()"><Plus :size="20" /></button></div></div>
          <div class="task-controls"><input v-model="query" type="search" :aria-label="tr('搜索任务')" :placeholder="tr('搜索任务')">
            <div class="segments" :aria-label="tr('任务筛选')"><button v-for="[key, label] in [['open','待办'],['unscheduled','未排程'],['done','已完成'],['all','全部']]" :key="key"
              :aria-pressed="filter === key" @click="filter = key">{{ tr(label) }}</button></div>
          </div>
          <ul v-if="shown.length" class="task-list">
            <li v-for="task in shown" :key="task.id" class="task-row" :class="{ complete: task.done }">
              <button class="checkbox" :aria-label="tr(task.done ? '恢复任务 ' : '完成任务 ') + task.name" @click="planner.toggle(task)"><Check v-if="task.done" :size="14" /></button>
              <button class="task-detail" @click="editTask(task)"><strong>{{ task.name }}</strong>
                <span>{{ tr('{n} 分钟', { n: task.done ? task.duration : task.remaining }) }}<span v-if="task.deadline"> · {{ tr('{time} 前', { time: format(task.deadline) }) }}</span></span>
              </button>
              <span class="priority" :class="{ high: task.priority >= 8 }">P{{ task.priority }}</span>
            </li>
          </ul>
          <div v-else class="empty"><span class="empty-icon"><ListTodo :size="23" /></span>
            <p>{{ tr(query ? '没有匹配的任务' : filter === 'done' ? '还没有已完成的任务' : filter === 'unscheduled' ? '没有未排程的任务' : '还没有待办任务') }}</p>
            <button v-if="!query && filter !== 'done'" class="text-button" @click="editTask()">{{ tr('添加任务') }}</button></div>
        </section>

        <section class="panel calendar-panel" :class="{ 'mobile-hidden': selected !== 'calendar' }" aria-labelledby="calendar-title">
          <div class="panel-heading"><div><h2 id="calendar-title">{{ tr('日程') }}</h2><p>{{ zone }}</p></div>
            <div class="actions"><button v-if="state.undo" class="button secondary compact" :disabled="saving" @click="planner.undo"><RotateCcw :size="15" />{{ tr('撤销') }}</button>
              <button class="button secondary compact" :disabled="!!proposal" @click="editEvent()"><Plus :size="16" />{{ tr('固定日程') }}</button></div></div>
          <div class="calendar-controls"><div class="actions">
              <button class="icon-button" :aria-label="tr('上一段日期')" @click="calendar?.go('prev')"><ArrowLeft :size="16" /></button>
              <button class="icon-button" :aria-label="tr('下一段日期')" @click="calendar?.go('next')"><ArrowRight :size="16" /></button>
              <button class="button secondary compact" @click="todayView">{{ tr('今天') }}</button></div>
            <strong>{{ title }}</strong>
            <div class="segments view-switch" :aria-label="tr('日程视图')"><button v-for="[key,label] in [['timeGridDay','日'],['timeGridWeek','周'],['listWeek','列表']]" :key="key"
              :aria-pressed="view === key" @click="calendar?.go(key)">{{ tr(label) }}</button></div></div>
          <div class="calendar-wrap">
            <WeekCalendar v-if="ready" ref="calendar" :state="active" :blocks="blocks" :conflict-ids="conflictIds" :mobile="mobile" :preview="!!proposal"
              @view="(label, next) => { title = label; view = next }" @open="openEvent" @move="planner.move" @create-event="editEvent" />
          </div>
        </section>
      </div>
    </main>
<dialog ref="dialog" aria-labelledby="dialog-title" @cancel.prevent="close" @click.self="close">
      <div v-if="mode" class="dialog-content">
        <header class="dialog-heading"><h2 id="dialog-title">{{ tr(headings[mode]) }}</h2>
          <button type="button" class="icon-button" :aria-label="tr('关闭')" @click="close"><X :size="20" /></button></header>
        <div v-if="error" class="banner error" role="alert">{{ tr(error) }}</div>

        <form v-if="mode === 'task'" @submit.prevent="finish(planner.editTask(form))">
          <label>{{ tr('任务名称') }}<input v-model="form.name" autocomplete="off" autofocus required maxlength="180"></label>
          <div class="fields"><label>{{ tr('总时长（分钟）') }}<input v-model="form.duration" type="number" min="1" :max="Math.max(1440, index.get(form.id)?.duration ?? 0)" required></label>
            <label>{{ tr('优先级（1–10）') }}<input v-model="form.priority" type="number" min="1" max="10" required></label></div>
          <label v-if="form.id && !form.done">{{ tr('剩余分钟') }}<input v-model="form.remaining" type="number" min="1" :max="form.duration" required></label>
          <label v-if="!form.id">{{ tr('重复') }}<select v-model="form.frequency"><option value="">{{ tr('不重复') }}</option><option v-for="(label, key) in repeat" :key="key" :value="key">{{ tr(label) }}</option></select></label>
          <div v-if="form.frequency" class="fields"><label>{{ tr('首次日期') }}<input v-model="form.anchor" type="date" required></label>
            <label>{{ tr('当天截止') }}<input v-model="form.dueClock" type="time"></label></div>
          <div v-else class="fields"><label>{{ tr('最早开始') }}<input v-model="form.release" type="datetime-local"></label>
            <label>{{ tr('截止时间') }}<input v-model="form.deadline" type="datetime-local"></label></div>
          <label>{{ tr('拆分的最小分钟数') }}<input v-model="form.splitMin" type="number" min="1" :max="Number(form.duration)" :placeholder="tr('留空表示不拆分')"></label>
          <fieldset v-if="!form.frequency && state.tasks.some(t => t.id !== form.id && (!t.done || form.dependsOn.includes(t.id)))">
            <legend>{{ tr('前置任务') }}</legend><div class="dependency-list"><label v-for="task in state.tasks.filter(t => t.id !== form.id && (!t.done || form.dependsOn.includes(t.id)))" :key="task.id" class="inline">
              <input v-model="form.dependsOn" type="checkbox" :value="task.id">{{ task.name }}</label></div>
          </fieldset>
          <div v-if="form.id && !form.done" class="actions">
            <button type="button" class="button secondary compact" @click="placeBlock(index.get(form.id))">{{ tr('手动安排') }}</button>
            <button type="button" class="button secondary compact" @click="finish(planner.snooze(form.id))">{{ tr('推迟至明天') }}</button>
          </div>
          <ul v-if="taskBlocks.length" class="block-list"><li v-for="block in taskBlocks" :key="block.id"><button type="button" class="text-button" @click="editBlock(block)">{{ time(block) }} <LockKeyhole v-if="block.locked" :size="13" /></button></li></ul>
          <div class="dialog-actions"><button v-if="form.id" type="button" class="button danger" @click="mode = 'delete'">{{ tr('删除') }}</button>
            <button type="submit" class="button primary" :disabled="saving">{{ tr('保存任务') }}</button></div>
        </form>

        <form v-else-if="mode === 'event'" @submit.prevent="finish(planner.saveEvent(form))">
          <label>{{ tr('日程名称') }}<input v-model="form.name" maxlength="180" required></label>
          <div class="fields"><label>{{ tr('开始') }}<input v-model="form.start" type="datetime-local" required></label><label>{{ tr('结束') }}<input v-model="form.end" type="datetime-local" required></label></div>
          <label class="inline"><input v-model="form.busy" type="checkbox">{{ tr('占用该时段') }}</label>
          <div class="dialog-actions"><button v-if="form.id" type="button" class="button danger" @click="finish(planner.removeEvent(form.id))">{{ tr('删除日程') }}</button>
            <button class="button primary" :disabled="saving">{{ tr('保存日程') }}</button></div>
        </form>

        <form v-else-if="mode === 'block'" @submit.prevent="moveFromForm">
          <strong>{{ name(form.taskId) }}</strong><p>{{ time(form) }}</p>
          <label>{{ tr('移至') }}<input v-model="form.moveTo" type="datetime-local" required></label>
          <div class="dialog-actions"><button v-if="form.locked" class="button secondary" type="button" @click="finish(planner.unlock(form.id))">{{ tr('解锁') }}</button>
            <button class="button primary" :disabled="saving"><LockKeyhole :size="15" />{{ tr('移动并锁定') }}</button></div>
        </form>

        <form v-else-if="mode === 'place'" @submit.prevent="placeFromForm">
          <strong>{{ name(form.taskId) }}</strong>
          <label>{{ tr('开始时间') }}<input v-model="form.moveTo" type="datetime-local" required></label>
          <label>{{ tr('安排分钟数') }}<input v-model="form.duration" type="number" :min="form.min" :max="form.remaining" required></label>
          <div class="dialog-actions"><button class="button primary" :disabled="saving"><LockKeyhole :size="15" />{{ tr('安排并锁定') }}</button></div>
        </form>

        <form v-else-if="mode === 'settings'" @submit.prevent="finish(planner.saveSettings(form))">
          <div class="fields"><label>{{ tr('规划天数') }}<input v-model="form.days" type="number" min="1" max="366" required></label>
            <label>{{ tr('任务间隔（分钟）') }}<input v-model="form.buffer" type="number" min="0" max="1439" required></label></div>
          <div class="fields">
            <label>{{ tr('语言') }}<select v-model="locale" :aria-label="tr('语言')"><option value="en">English</option><option value="zh">简体中文</option></select></label>
            <label>{{ tr('外观') }}<select v-model="theme" :aria-label="tr('外观')"><option value="auto">{{ tr('跟随系统') }}</option><option value="light">{{ tr('浅色') }}</option><option value="dark">{{ tr('深色') }}</option></select></label>
          </div>
          <div v-if="android">
            <button type="button" class="button secondary" @click="toggleReminders">{{ tr(reminders ? '关闭系统提醒' : '启用系统提醒') }}</button>
            <p class="hint">{{ tr('系统闹钟可能因省电或系统设置延迟。') }}</p>
          </div>
          <label>{{ tr('时区') }}<input v-model="form.zone" placeholder="Asia/Shanghai" required></label>
          <p class="hint">{{ tr('可填多个时段，如 09:00–12:00, 14:00–18:00。留空表示当天不排任务。') }}</p>
          <div class="shift-list"><label v-for="(day, i) in weekdays" :key="day">{{ tr(day) }}<input v-model="form.week[i]" :aria-label="tr('{day}可用时段', { day: tr(day) })"></label></div>
          <label>{{ tr('特殊日期') }}<textarea v-model="form.exceptions" rows="3" placeholder="2026-12-31 09:00–11:30"></textarea></label>
          <p class="hint">{{ tr('每行一个日期。仅填日期可设为全天不可用。') }}</p>
          <div class="dialog-actions"><button class="button primary" :disabled="saving">{{ tr('保存设置') }}</button></div>
        </form>

        <div v-else-if="mode === 'data'" class="data-menu">
          <p>{{ tr('导出完整备份以便换机或恢复。ICS 文件可与系统日历交换。') }}</p>
          <button class="button secondary" @click="planner.backup"><ArrowDownToLine :size="17" />{{ tr('导出 JSON 备份') }}</button>
          <button v-if="android" class="button secondary" @click="planner.shareJson"><ArrowUpFromLine :size="17" />{{ tr('分享或保存文件') }}</button>
          <button class="button secondary" @click="planner.exportICS"><ArrowDownToLine :size="17" />{{ tr('导出 ICS 日历') }}</button>
          <button class="button secondary" @click="browse('json')"><ArrowUpFromLine :size="17" />{{ tr('从 JSON 恢复或迁移') }}</button>
          <button class="button secondary" @click="browse('ics')"><ArrowUpFromLine :size="17" />{{ tr('导入 ICS 日程') }}</button>
          <button v-if="!android" class="button secondary" @click="legacy">{{ tr('检查同站点的旧版数据') }}</button>
        </div>

        <div v-else-if="mode === 'import'">
          <p v-if="candidate.kind === 'json'">{{ tr('此备份包含 {n} 项任务（{d} 项已完成）和 {e} 个日程。恢复会替换本机内容。', { n: candidate.data.tasks.length, d: candidate.data.tasks.filter(t => t.done).length, e: candidate.data.events.length }) }}</p>
          <p v-else>{{ tr('将合并 {n} 个日历事件。周期事件按导入时的日期范围展开，再次导入会更新相同条目。', { n: candidate.data.length }) }}</p>
          <div class="dialog-actions"><button class="button secondary" @click="close">{{ tr('取消') }}</button><button class="button primary" :disabled="saving" @click="finish(planner.importData(candidate))">{{ tr('确认导入') }}</button></div>
        </div>

        <div v-else-if="mode === 'delete'">
          <p>{{ tr('删除「{name}」及其时间块？', { name: form.name }) }}</p>
          <div class="dialog-actions"><button class="button secondary" @click="mode = 'task'">{{ tr('返回') }}</button><button class="button danger" @click="finish(planner.removeTask(form.id))">{{ tr('确认删除') }}</button></div>
        </div>

        <ul v-else-if="mode === 'series'" class="task-list">
          <li v-for="template in state.series" :key="template.id" class="task-row"><span class="task-detail"><strong>{{ template.name }}</strong><span>{{ tr(repeat[template.frequency]) }}</span></span>
            <button class="button secondary compact" :disabled="saving" @click="planner.stopRepeat(template.id)">{{ tr('停止重复') }}</button></li>
        </ul>
      </div>
    </dialog>
    <input ref="fileInput" type="file" hidden :accept="fileType === 'json' ? '.json,application/json' : '.ics,text/calendar'" @change="fileChosen">
  </div>
</template>
