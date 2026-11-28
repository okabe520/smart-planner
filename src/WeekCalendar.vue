<script setup>
import { computed, ref } from 'vue'
import FullCalendar from '@fullcalendar/vue3'
import interaction from '@fullcalendar/interaction'
import list from '@fullcalendar/list'
import timeGrid from '@fullcalendar/timegrid'
import luxon3 from '@fullcalendar/luxon3'
import zh from '@fullcalendar/core/locales/zh-cn'
import { locale } from './preferences.mjs'
import { toDate, toMinute, clock } from './time.mjs'

const props = defineProps({ state: Object, blocks: Array, conflictIds: Array, mobile: Boolean, preview: Boolean })
const emit = defineEmits(['create-event', 'open', 'move', 'view'])
const calendar = ref()
const events = computed(() => {
  const map = new Map(props.state.tasks.map(task => [task.id, task]))
  return [
    ...props.state.events.map(event => ({
      id: event.id, title: event.name, start: toDate(event.start), end: toDate(event.end), allDay: Boolean(event.allDay), editable: false,
      classNames: [event.busy ? 'fixed-event' : 'available-event', props.conflictIds.includes(event.id) && 'conflict-event'].filter(Boolean), extendedProps: { kind: 'event' },
    })),
    ...props.blocks.filter(block => map.has(block.taskId)).map(block => {
      const task = map.get(block.taskId)
      return {
        id: block.id, title: task.name, start: toDate(block.start), end: toDate(block.end),
        editable: !props.preview && !task.done, durationEditable: false,
        classNames: [task.done ? 'done-event' : block.locked ? 'locked-event' : 'task-event',
          props.conflictIds.includes(block.id) && 'conflict-event'].filter(Boolean),
        extendedProps: { kind: 'task', locked: block.locked },
      }
    }),
  ]
})
const options = computed(() => ({
  plugins: [timeGrid, interaction, list, luxon3], locale: locale.value === 'zh' ? zh : 'en',
  initialView: props.mobile ? 'listWeek' : 'timeGridWeek', headerToolbar: false,
  timeZone: props.state.rules.zone, height: props.mobile ? 'auto' : 630, nowIndicator: true, firstDay: 1, allDaySlot: true,
  slotDuration: '00:30:00', scrollTime: '08:00:00',
  slotLabelFormat: { hour: '2-digit', minute: '2-digit', hour12: false },
  eventTimeFormat: { hour: '2-digit', minute: '2-digit', hour12: false },
  businessHours: props.state.rules.week.flatMap((shifts, day) => shifts.map(([start, end]) => ({
    daysOfWeek: [(day + 1) % 7], startTime: clock(start), endTime: clock(end),
  }))),
  events: events.value, selectable: !props.preview, selectMirror: true,
  select: ({ start, end }) => emit('create-event', toMinute(start), toMinute(end)),
  eventClick: ({ event }) => emit('open', event.extendedProps.kind, event.id),
  eventDrop: ({ event, revert }) => {
    const start = toMinute(event.start), end = toMinute(event.end)
    revert()
    emit('move', event.id, start, end)
  },
  datesSet: ({ view }) => emit('view', view.title, view.type),
}))
defineExpose({
  go(action) {
    const api = calendar.value?.getApi()
    if (!api) return
    if (['prev', 'next', 'today'].includes(action)) api[action]()
    else if (action === 'resize') api.updateSize()
    else api.changeView(action)
  },
})
</script>

<template>
  <FullCalendar ref="calendar" :options="options">
    <template #eventContent="{ timeText, event }">
      <span class="calendar-event-label"><span v-if="timeText" class="calendar-event-time">{{ timeText }}</span>
        {{ event.extendedProps.locked ? '· ' : '' }}{{ event.title }}</span>
    </template>
  </FullCalendar>
</template>
