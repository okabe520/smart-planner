import { Capacitor, registerPlugin } from '@capacitor/core'

const PlannerFiles = registerPlugin('PlannerFiles')
export async function saveBackup(name, contents, mime) {
  return (await PlannerFiles.save({ name, contents, mime })).saved
}

export const android = Capacitor.getPlatform() === 'android'
const reminderKey = 'planner.android.reminders'
export const remindersEnabled = () => android && localStorage.getItem(reminderKey) === 'true'
let reminderQueue = Promise.resolve()

export async function connectAndroidBackButton() {
  if (!android) return null
  const { App } = await import('@capacitor/app')
  return App.addListener('backButton', () => {
    const handled = !window.dispatchEvent(new Event('planner-back', { cancelable: true }))
    if (!handled) App.minimizeApp()
  })
}

export async function shareBackup(name, contents, chooserTitle) {
  const [{ Filesystem, Directory, Encoding }, { Share }] = await Promise.all([
    import('@capacitor/filesystem'), import('@capacitor/share'),
  ])
  const { uri } = await Filesystem.writeFile({
    path: 'planner-export/' + name, data: contents, directory: Directory.Cache, encoding: Encoding.UTF8, recursive: true,
  })
  await Share.share({ files: [uri], dialogTitle: chooserTitle })
}

export function notificationItems(snapshot, labels, now = Date.now()) {
  const active = new Map(snapshot.tasks.filter(task => !task.done).map(task => [task.id, task]))
  const events = []
  for (const task of active.values()) {
    if (task.deadline != null) events.push({ title: labels.deadline, body: task.name, date: (task.deadline - 15) * 60000 })
  }
  for (const block of snapshot.blocks) {
    const task = active.get(block.taskId)
    if (task) events.push({ title: labels.start, body: task.name, date: (block.start - 5) * 60000 })
  }
  return events.filter(row => row.date > now)
    .sort((a, b) => a.date - b.date).slice(0, 48)
    .map(({ date, ...row }, index) => ({ ...row, id: 10000 + index, schedule: { at: new Date(date) }, channelId: 'planner-reminders' }))
}

export function refreshReminders(snapshot, labels) {
  if (!android) return Promise.resolve()
  const operation = reminderQueue.then(async () => {
    const { LocalNotifications } = await import('@capacitor/local-notifications')
    if (remindersEnabled() && (await LocalNotifications.checkPermissions()).display !== 'granted') return
    const pending = (await LocalNotifications.getPending()).notifications
    const planner = pending.filter(row => row.id >= 10000 && row.id < 10048)
    if (planner.length) await LocalNotifications.cancel({ notifications: planner })
    if (!remindersEnabled()) return
    await LocalNotifications.createChannel({ id: 'planner-reminders', name: 'Planner reminders', importance: 3 })
    const notifications = notificationItems(snapshot, labels)
    if (notifications.length) await LocalNotifications.schedule({ notifications })
  })
  reminderQueue = operation.catch(() => {})
  return operation
}

export async function setReminders(enabled, snapshot, labels) {
  if (!android) return false
  if (enabled) {
    const { LocalNotifications } = await import('@capacitor/local-notifications')
    const result = await LocalNotifications.requestPermissions()
    if (result.display !== 'granted') return false
  }
  localStorage.setItem(reminderKey, String(enabled))
  await refreshReminders(snapshot, labels)
  return enabled
}
