import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { mkdir, readFile } from 'node:fs/promises'
import { extname, resolve, sep } from 'node:path'
import { chromium } from 'playwright'

const root = resolve('dist/build/h5')
const mime = {'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.png':'image/png'}
let browser, server, origin
before(async () => {
  server = createServer(async (req,res) => {
    const url = new URL(req.url,'http://localhost')
    const path = resolve(root,'.' + (url.pathname === '/' ? '/index.html' : url.pathname))
    if (!path.startsWith(root + sep)) { res.writeHead(403).end(); return }
    try {
      const data = await readFile(path)
      res.writeHead(200, {'Content-Type':mime[extname(path)] || 'application/octet-stream'}).end(data)
    } catch { res.writeHead(404).end() }
  })
  await new Promise(resolve => server.listen(0,'127.0.0.1',resolve))
  origin = 'http://127.0.0.1:' + server.address().port
  const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE
  browser = await chromium.launch(executablePath ? {executablePath} : {})
})
after(async () => {
  await browser?.close()
  if (server) await new Promise(resolve=>server.close(resolve))
})

const tab = async (p, label) => p.getByText(label,{exact:true}).last().click()
const field = (p, id) => p.getByTestId(id).locator('input')
const card = (p, name) => p.locator('.task-card').filter({hasText:name})
async function add(p,name,duration,priority) {
  await field(p,'taskName').fill(name)
  await field(p,'taskTime').fill(duration)
  await field(p,'taskPriority').fill(priority)
  await p.getByText('创建任务',{exact:true}).tap()
  try {
    await p.getByText('✓ 任务创建成功！',{exact:true}).waitFor()
  } catch (error) {
    const diagnostic = await p.evaluate(() => ({
      inputs: [...document.querySelectorAll('input')].map(input => input.value),
      feedback: document.querySelector('.msg')?.textContent,
      tasks: JSON.parse(localStorage.getItem('smart-planner.v1') || '{}').data?.tasks?.length,
    }))
    throw new Error('Task ' + name + ' creation feedback: ' + JSON.stringify(diagnostic), {cause:error})
  }
}

test('mobile production H5 edits settings and tasks and reloads them across tabs', async () => {
  const context = await browser.newContext({ viewport:{width:390,height:844}, isMobile:true, hasTouch:true })
  const p = await context.newPage()
  p.setDefaultTimeout(7000)
  const errors = []
  p.on('pageerror',error => errors.push(error.message))
  await p.goto(origin)
  await tab(p,'设置')
  for (const [id,value] of Object.entries({days:'1',startHour:'09',startMinute:'00',endHour:'10',endMinute:'00',breakTime:'10'})) {
    await field(p,id).fill(value)
  }
  await p.getByText('保存设置',{exact:true}).click()
  await p.getByText('✓ 设置已保存！',{exact:true}).waitFor()
  await tab(p,'新任务')
  await field(p,'taskName').fill('   ')
  await field(p,'taskTime').fill('30')
  await field(p,'taskPriority').fill('5')
  await p.getByText('创建任务',{exact:true}).tap()
  await p.getByText('请输入任务名称',{exact:true}).waitFor()
  await add(p,'常规备课','30','4')
  await add(p,'紧急作业','40','10')
  await add(p,'长时间项目','90','3')
  await tab(p,'计划本')
  await p.getByText('Day 1',{exact:true}).waitFor()
  assert.match(await card(p,'紧急作业').innerText(),/09:00 ~ 09:40/)
  assert.match(await card(p,'常规备课').innerText(),/规划期剩余时段不足/)
  assert.match(await card(p,'长时间项目').innerText(),/时长超过每日可用时段/)
  assert.equal(await p.getByText('Day 2',{exact:true}).count(),0)
  await card(p,'紧急作业').locator('.task-left').click()
  assert.match(await card(p,'常规备课').innerText(),/09:00 ~ 09:30/)
  assert.match(await card(p,'紧急作业').getAttribute('class'),/task-done/)
  await card(p,'长时间项目').locator('.del-btn').click()
  await card(p,'长时间项目').waitFor({state:'detached'})
  await p.reload()
  await card(p,'紧急作业').waitFor()
  assert.match(await card(p,'紧急作业').getAttribute('class'),/task-done/)
  assert.equal(await p.locator('.task-card').count(),2)
  const quote = await p.locator('.quote-text').innerText()
  await p.reload()
  await card(p,'紧急作业').waitFor()
  assert.equal(await p.locator('.quote-text').innerText(),quote)
  assert.deepEqual(await p.locator('.stats .stat-num').allInnerTexts(),['2','1','1'])
  assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth <= innerWidth))
  await mkdir('test-results',{recursive:true})
  await p.screenshot({path:'test-results/planner-mobile.png',fullPage:true})
  const url = p.url()
  await p.close()
  const reopened = await context.newPage()
  await reopened.goto(url)
  await card(reopened,'常规备课').waitFor()
  assert.match(await card(reopened,'紧急作业').getAttribute('class'),/task-done/)
  await tab(reopened,'设置')
  assert.equal(await field(reopened,'days').inputValue(),'1')
  assert.equal(Number(await field(reopened,'startHour').inputValue()),9)
  await tab(reopened,'蓝牙')
  await reopened.getByText(/当前平台不提供本应用使用的低功耗蓝牙接口/).waitFor()
  assert.equal(await reopened.getByText('开始扫描',{exact:true}).count(),0)
  assert.deepEqual(errors,[])
  await context.close()
})

test('real H5 migrates legacy localStorage and retains raw rows', async () => {
  const context = await browser.newContext({viewport:{width:360,height:800}})
  await context.addInitScript(() => {
    if (!localStorage.getItem('tasks')) {
      localStorage.setItem('tasks',JSON.stringify({type:'object',data:[
        {name:'旧任务甲',duration:'15',priority:'10',done:false,h3:99},
        {name:'旧任务乙',duration:22,priority:1,done:true},
        {name:'需复核的旧记录',duration:'bad',priority:1},
      ]}))
      for (const [key,value] of Object.entries({days:'2', start:'540',end:'600',breakTime:'0'})) {
        localStorage.setItem(key,value)
      }
    }
  })
  const p=await context.newPage()
  p.setDefaultTimeout(7000)
  await p.goto(origin)
  await tab(p,'计划本')
  await card(p,'旧任务甲').waitFor()
  assert.match(await card(p,'旧任务甲').innerText(),/09:00 ~ 09:15/)
  await p.getByText(/需复核的旧记录/).waitFor()
  await card(p,'旧任务甲').locator('.task-left').click()
  await p.reload()
  await card(p,'旧任务甲').waitFor()
  assert.match(await card(p,'旧任务甲').getAttribute('class'),/task-done/)
  const stored=await p.evaluate(()=>({
    raw:JSON.parse(localStorage.getItem('tasks')).data,
    current:JSON.parse(localStorage.getItem('smart-planner.v1')).data,
  }))
  assert.equal(stored.raw.length,3)
  assert.equal(stored.raw[0].h3,99)
  assert.equal(stored.current.tasks[0].h3,undefined)
  assert.equal(stored.current.tasks[0].done,true)
  assert.equal(stored.current.recovery.length,1)
  await context.close()
})
