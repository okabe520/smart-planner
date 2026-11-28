import test from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdtemp, mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { chromium } from 'playwright'
import { fresh, makeTask } from '../src/state.mjs'

const temp = process.env.TEMP
if (!temp) throw new Error('Set TEMP to a writable development cache before running the browser tests.')
const root = await mkdtemp(join(temp, 'planner-browser-'))
const paths = { desktop: join(root, 'desktop'), mobile: join(root, 'mobile') }
const base = 'http://127.0.0.1:4268'
const fixedDate = new Date('2026-11-30T07:00:00Z')
const chrome = process.env.PLANNER_CHROME
function button(page, name) { return page.getByRole('button', { name, exact: true }) }
async function assertText(locator, expected) {
  await locator.filter({ hasText: expected }).waitFor({ state: 'visible' })
  assert.match(await locator.innerText(), expected)
}
async function task(page, name, mins = 30, priority = 7) {
  await button(page, '新任务').click()
  await page.getByLabel('任务名称').fill(name)
  await page.getByLabel('总时长（分钟）').fill(String(mins))
  await page.getByLabel('优先级（1–10）').fill(String(priority))
  await button(page, '保存任务').click()
  await closeAfterSave(page)
}
async function closeAfterSave(page) {
  const result = await Promise.race([
    page.getByRole('dialog').waitFor({ state: 'hidden' }).then(() => null),
    page.getByRole('dialog').getByRole('alert').waitFor({ state: 'visible' }).then(() => page.getByRole('dialog').getByRole('alert').innerText()),
  ])
  if (result) throw new Error(result)
}
async function plan(page) {
  await button(page, '生成计划').click()
  await page.getByRole('heading', { name: '排程预览' }).waitFor()
}
async function apply(page) {
  await button(page, '应用计划').click()
  await page.getByRole('heading', { name: '排程预览' }).waitFor({ state: 'hidden' })
}
async function event(page, name, start, end) {
  await button(page, '固定日程').click()
  await page.getByLabel('日程名称').fill(name)
  await page.getByLabel('开始', { exact: true }).fill(start)
  await page.getByLabel('结束', { exact: true }).fill(end)
  await button(page, '保存日程').click()
  await page.getByRole('dialog').waitFor({ state: 'hidden' })
}
async function boot(page) {
  await page.clock.setFixedTime(fixedDate)
  await page.goto(base)
  await page.locator('button:enabled', { hasText: '生成计划' }).waitFor()
}

test('production desktop and mobile use a browser, real IndexedDB, worker, calendar and offline assets', { timeout: 120000 }, async t => {
  const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', '4268', '--strictPort'],
    { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true })
  t.after(() => server.kill())
  for (let i = 0; i < 50; i++) {
    if (server.exitCode !== null) throw new Error('Vite preview did not start')
    if (await fetch(base).then(res => res.ok, () => false)) break
    await new Promise(resolve => setTimeout(resolve, 100))
  }
  const browserArgs = { executablePath: chrome || undefined, headless: true, timezoneId: 'UTC', locale: 'zh-CN' }
  const desktop = await chromium.launchPersistentContext(paths.desktop, {
    ...browserArgs, viewport: { width: 1400, height: 1000 },
  })
  t.after(() => desktop.close())
  const page = desktop.pages()[0]
  const pageErrors = []
  page.on('pageerror', error => pageErrors.push(error.message))
  await boot(page)

  await task(page, '复习章节', 45, 9)
  await task(page, '整理书桌', 30, 4)
  await event(page, '团队会议', '2026-11-30T08:00', '2026-11-30T09:00')
  await plan(page)
  await assertText(page.getByRole('region', { name: '排程预览' }), /2 个新增或移动.*0 项待排/)
  await apply(page)
  const block = page.locator('.fc-event', { hasText: '复习章节' }).first()
  await block.click()
  await page.getByLabel('移至', { exact: true }).fill('2026-11-30T11:00')
  await button(page, '移动并锁定').click()
  await closeAfterSave(page)
  await page.locator('.locked-event', { hasText: '复习章节' }).first().waitFor()
  await event(page, '新增会议', '2026-11-30T09:50', '2026-11-30T10:15')
  await plan(page)
  await assertText(page.getByRole('region', { name: '排程预览' }), /1 个新增或移动.*1 个移出.*0 项待排/)
  await apply(page)
  await button(page, '撤销').click()
  await assertText(page.getByRole('status').filter({ hasText: '已还原上一份计划' }), /已还原上一份计划/)
  await plan(page)
  await apply(page)
  await event(page, '冲突会议', '2026-11-30T11:15', '2026-11-30T11:30')
  await plan(page)
  await assertText(page.getByRole('region', { name: '排程预览' }), /存在锁定冲突/)
  await button(page, '取消').click()
  await assertText(page.locator('.conflict-banner'), /1 处日程冲突/)
  await page.locator('.conflict-event', { hasText: '复习章节' }).waitFor()
  await page.getByLabel('搜索任务').fill('书桌')
  assert.equal(await page.locator('.task-row').count(), 1)
  await page.getByLabel('搜索任务').clear()
  await button(page, '完成任务 整理书桌').click()
  await button(page, '已完成').click()
  await assertText(page.locator('.task-list'), /整理书桌/)
  await button(page, '待办').click()
  await button(page, '备份与导入').click()
  const download = page.waitForEvent('download')
  await button(page, '导出 JSON 备份').click()
  const backup = join(root, 'backup.json')
  await (await download).saveAs(backup)
  await button(page, '关闭').click()
  await button(page, '可用时间设置').click()
  await page.getByLabel('语言', { exact: true }).selectOption('en')
  await page.getByLabel('Appearance', { exact: true }).selectOption('dark')
  assert.equal(await page.locator('html').getAttribute('lang'), 'en-US')
  assert.equal(await page.locator('html').getAttribute('data-theme'), 'dark')
  await button(page, 'Close').click()
  await page.getByRole('heading', { name: 'My plan' }).waitFor()
  await button(page, 'Dismiss notice').click()
  await page.screenshot({ path: join(root, 'planner-desktop.png') })
  await button(page, 'Availability and preferences').click()
  await page.getByLabel('Appearance', { exact: true }).selectOption('light')
  await page.getByLabel('Language', { exact: true }).selectOption('zh')
  await button(page, '关闭').click()
  await page.evaluate(() => navigator.serviceWorker.ready)
  await page.reload()
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null)
  await desktop.setOffline(true)
  await page.reload()
  await assertText(page.locator('.task-list'), /复习章节/)
  await task(page, '离线安排')
  await page.locator('.task-detail', { hasText: '离线安排' }).click()
  await button(page, '手动安排').click()
  await page.getByLabel('开始时间').fill('2026-11-30T14:00')
  await button(page, '安排并锁定').click()
  await closeAfterSave(page)
  await page.reload()
  await assertText(page.locator('.task-list'), /离线安排/)
  await plan(page)
  await button(page, '取消').click()
  assert.deepEqual(pageErrors, [])

  const mobile = await chromium.launchPersistentContext(paths.mobile, {
    ...browserArgs, viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true,
  })
  t.after(() => mobile.close())
  const phone = mobile.pages()[0]
  await boot(phone)
  await button(phone, '备份与导入').click()
  const picker = phone.waitForEvent('filechooser')
  await button(phone, '从 JSON 恢复或迁移').click()
  await (await picker).setFiles(backup)
  await assertText(phone.getByRole('dialog'), /2 项任务（1 项已完成）和 3 个日程/)
  await button(phone, '确认导入').click()
  await assertText(phone.locator('.task-list'), /复习章节/)
  await button(phone, '日程').click()
  await phone.locator('.fc-listWeek-view').waitFor()
  await phone.locator('.fc-event', { hasText: '复习章节' }).first().click()
  await assertText(phone.getByRole('dialog'), /调整时间块/)
  await button(phone, '关闭').click()
  assert.ok(await phone.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  await phone.screenshot({ path: join(root, 'planner-mobile.png') })

  const large = fresh()
  large.rules = { zone: 'UTC', days: 14, buffer: 5, exceptions: {},
    week: Array.from({ length: 7 }, () => [[540, 720], [780, 1020]]) }
  large.tasks = Array.from({ length: 100 }, (_, i) => makeTask({
    id: 'benchmark-' + i, name: '测试任务 ' + i, duration: 15 + (i * 17 % 77), priority: 1 + i % 10,
  }))
  await button(phone, '备份与导入').click()
  const loadLarge = phone.waitForEvent('filechooser')
  await button(phone, '从 JSON 恢复或迁移').click()
  await (await loadLarge).setFiles({ name: 'large.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(large)) })
  await button(phone, '确认导入').click()
  await assertText(phone.locator('.metrics'), /100 项待排/)
  const cdp = await mobile.newCDPSession(phone)
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 })
  const started = performance.now()
  await plan(phone)
  const duration = Math.round(performance.now() - started)
  await assertText(phone.getByRole('region', { name: '排程预览' }), /100 个新增或移动.*0 项待排/)
  await cdp.detach()
  console.log('Mobile viewport with 4x CPU throttling, 100 tasks from click to preview: ' + duration + ' ms')
  console.log('Browser screenshots: ' + root)
})
