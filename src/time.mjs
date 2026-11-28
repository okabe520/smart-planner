import { Temporal } from '@js-temporal/polyfill'

export const minute = 60000
export const localZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone
export const toMinute = value => Math.floor(new Date(value).getTime() / minute)
export const toDate = value => new Date(value * minute)
export const nowMinute = () => Math.ceil(Date.now() / minute)

export function dateAt(value, zone) {
  return Temporal.Instant.fromEpochMilliseconds(value * minute).toZonedDateTimeISO(zone).toPlainDate()
}

export function atClock(day, time, zone) {
  const date = Temporal.PlainDate.from(day)
  if (time === 1440) return atClock(date.add({ days: 1 }), 0, zone)
  const hours = Math.floor(time / 60)
  const minutes = time % 60
  return date.toZonedDateTime({ timeZone: zone, plainTime: { hour: hours, minute: minutes } }).epochMilliseconds / minute
}

export function fromInput(value, zone) {
  if (!value) return null
  return Temporal.PlainDateTime.from(value).toZonedDateTime(zone, { disambiguation: 'reject' }).epochMilliseconds / minute
}

export function toInput(value, zone) {
  if (value == null) return ''
  return Temporal.Instant.fromEpochMilliseconds(value * minute).toZonedDateTimeISO(zone).toPlainDateTime().toString({ smallestUnit: 'minute' })
}

export function clock(value) {
  return String(Math.floor(value / 60)).padStart(2, '0') + ':' + String(value % 60).padStart(2, '0')
}

export function clockMinute(value) {
  if (!/^\d{2}:\d{2}$/.test(value)) return NaN
  const [hour, mins] = value.split(':').map(Number)
  if (mins > 59 || hour > 24 || (hour === 24 && mins)) return NaN
  return hour * 60 + mins
}
