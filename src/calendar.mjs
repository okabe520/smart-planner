import ICAL from 'ical.js'
import { atClock, dateAt, toDate, minute, localZone } from './time.mjs'

export function readCalendar(text, from, through, zone = localZone()) {
  const inMinutes = (time, fallbackZone = zone) => {
    if (time.isDate || !time.zone || time.zone.tzid === 'floating') {
      const day = String(time.year).padStart(4, '0') + '-' + String(time.month).padStart(2, '0') + '-' + String(time.day).padStart(2, '0')
      return atClock(day, time.isDate ? 0 : time.hour * 60 + time.minute, time.isDate ? zone : fallbackZone) + (time.isDate ? 0 : time.second / 60)
    }
    return time.toJSDate().getTime() / minute
  }
  const component = new ICAL.Component(ICAL.parse(text))
  if (component.name !== 'vcalendar') throw new Error('文件不是 iCalendar 日历')
  const events = new Map()
  for (const timezone of component.getAllSubcomponents('vtimezone')) {
    ICAL.TimezoneService.register(new ICAL.Timezone(timezone))
  }
  const rows = component.getAllSubcomponents('vevent').map(item => new ICAL.Event(item))
  const masters = rows.filter(event => !event.isRecurrenceException())
  for (const event of masters) {
    const exceptions = rows.filter(row => row.isRecurrenceException() && row.uid === event.uid)
    for (const exception of exceptions) event.relateException(exception)
    const isRecurring = event.isRecurring()
    const add = (start, end, key, name, source) => {
      const startZone = source.component.getFirstProperty('dtstart')?.getParameter('tzid')
      const endZone = source.component.getFirstProperty('dtend')?.getParameter('tzid') ?? startZone
      const a = Math.floor(inMinutes(start, startZone)), b = Math.ceil(inMinutes(end, endZone))
      if (!Number.isSafeInteger(a) || !Number.isSafeInteger(b) || b <= a || b <= from || a >= through) return
      if (source.component.getFirstPropertyValue('status') === 'CANCELLED') return
      const uid = String(event.uid ?? event.summary ?? 'ics')
      const stable = Array.from(uid).reduce((hash, char) => Math.imul(hash ^ char.codePointAt(0), 16777619) >>> 0, 2166136261)
      const id = 'ics:' + stable.toString(36) + ':' + key
      events.set(id, { id, name: name || '日历事件', start: a, end: b,
        ...(start.isDate ? { allDay: true } : {}),
        busy: source.component.getFirstPropertyValue('transp') !== 'TRANSPARENT' })
    }
    if (!isRecurring) {
      add(event.startDate, event.endDate, 'single', event.summary, event)
      continue
    }
    let current, count = 0
    const iterator = event.iterator()
    while ((current = iterator.next())) {
      if (++count > 100000) throw new Error('日历的重复事件过多，请缩小导出范围')
      if (inMinutes(current, event.component.getFirstProperty('dtstart')?.getParameter('tzid')) >= through) break
      const occurrence = event.getOccurrenceDetails(current)
      add(occurrence.startDate, occurrence.endDate, current.toString(), occurrence.item.summary, occurrence.item)
    }
  }
  return [...events.values()]
}

export function exportCalendar(events, blocks, tasks, zone = localZone()) {
  const component = new ICAL.Component(['vcalendar', [], []])
  component.addPropertyWithValue('version', '2.0')
  component.addPropertyWithValue('prodid', '-//Smart Planner//Local Planner//ZH')
  for (const entry of [...events, ...blocks]) {
    const row = new ICAL.Component('vevent')
    row.addPropertyWithValue('uid', entry.id + '@smart-planner')
    row.addPropertyWithValue('dtstamp', ICAL.Time.fromJSDate(new Date(), true))
    const toCalendarTime = value => entry.allDay ?
      ICAL.Time.fromDateString(dateAt(value, zone).toString()) : ICAL.Time.fromJSDate(toDate(value), true)
    row.addPropertyWithValue('dtstart', toCalendarTime(entry.start))
    row.addPropertyWithValue('dtend', toCalendarTime(entry.end))
    row.addPropertyWithValue('summary', entry.name ?? tasks.find(task => task.id === entry.taskId)?.name ?? '任务')
    if (entry.busy === false) row.addPropertyWithValue('transp', 'TRANSPARENT')
    component.addSubcomponent(row)
  }
  return component.toString() + '\r\n'
}
