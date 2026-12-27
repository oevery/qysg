import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import { after, before, test } from 'node:test'
import { chromium } from 'playwright'
import { createServer } from 'vite'

let server
let browser

before(async () => {
  server = await createServer({
    root: 'playground',
    server: { host: '127.0.0.1', port: 0 },
  })
  await server.listen()
  browser = await chromium.launch({ channel: 'chrome' })
})

after(async () => {
  await Promise.all([
    browser?.close(),
    server?.close(),
  ])
})

async function workbench(t) {
  const origin = server.resolvedUrls.local[0]
  const page = await browser.newPage()
  t.after(() => page.close())
  page.setDefaultTimeout(10000)
  await page.route('**/*', route => route.request().url().startsWith(origin)
    ? route.continue()
    : route.abort())
  await page.goto(origin)
  const host = page.frameLocator('iframe')
  const view = host.frameLocator('iframe')
  await host.locator('#screens:enabled:has(option)').waitFor()
  return {
    page,
    host,
    view,
    panel: view.locator('dialog[open]'),
    size: host.locator('#size'),
    keyword: view.locator('[name=keyword]'),
  }
}

test('浏览布局、筛选、吸顶和选择器键盘操作', async (t) => {
  const { page, host, view, panel, size, keyword } = await workbench(t)
  for (const width of [320, 375, 390, 420, 768]) {
    await size.selectOption(String(width))
    const layout = await view.locator('article').first().evaluate((row) => {
      const intro = row.querySelector('p')
      const controls = document.querySelectorAll('form[role=search] > :not(dialog)')
      return {
        width: window.innerWidth,
        overflow: document.documentElement.scrollWidth - window.innerWidth,
        heights: Array.from(controls, element => element.getBoundingClientRect().height),
        top: row.getBoundingClientRect().top,
        height: row.getBoundingClientRect().height,
        lines: Math.round(intro.offsetHeight / Number.parseFloat(getComputedStyle(intro).lineHeight)),
      }
    })
    assert.equal(layout.width, width)
    assert.equal(layout.overflow, 0)
    assert.deepEqual(layout.heights, [36, 36, 36])
    assert.ok(layout.top <= 145 && layout.height >= 104 && layout.height <= 116, JSON.stringify(layout))
    assert.equal(layout.lines, 1)
  }
  await size.selectOption('320')
  await view.getByLabel('切换网格').click()
  const gridLines = await view.locator('[data-book]').first().evaluate((title) => {
    const original = title.textContent
    title.textContent = original.repeat(10)
    const lines = title.offsetHeight / Number.parseFloat(getComputedStyle(title).lineHeight)
    title.textContent = original
    return Math.round(lines)
  })
  assert.equal(gridLines, 2)
  await view.getByLabel('切换列表').click()
  await page.setViewportSize({ width: 900, height: 420 })
  await view.getByText('筛选', { exact: true }).click()
  const confirm = view.getByRole('button', { name: '确认' })
  await confirm.waitFor()
  await view.locator('dialog[open]').evaluate(async (dialog) => {
    await Promise.all(dialog.getAnimations().map(animation => animation.finished))
  })
  assert.ok(await confirm.evaluate(el => el.getBoundingClientRect().bottom <= innerHeight && el.getBoundingClientRect().top > 0))
  await view.getByRole('button', { name: '取消' }).click()
  await page.setViewportSize({ width: 1280, height: 720 })
  await size.selectOption('375')
  await view.getByText('加载更多').click()
  await view.getByText('已加载 16 本').waitFor()
  const scope = view.locator('[name=scope]')
  await scope.click()
  assert.equal(await panel.locator(':focus').textContent(), '书名')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Escape')
  await panel.waitFor({ state: 'hidden' })
  assert.ok(await scope.evaluate(el => document.activeElement === el && el.value === 'title'))
  await scope.press('Enter')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  assert.equal(await view.locator('[data-book]').count(), 16)
  assert.equal(await scope.evaluate(el => el.value), 'author')
  await view.getByText('加载更多').click()
  await view.getByText('已加载 24 本').waitFor()
  await keyword.evaluate(() => window.scrollTo(0, 700))
  assert.ok(await keyword.evaluate(el => window.scrollY >= 700 && el.getBoundingClientRect().top >= 0))
  await keyword.evaluate(() => window.scrollTo(0, 0))
  await view.getByLabel('刷新').click()
  await view.getByText('已加载 8 本').waitFor()
  const log = await host.locator('body').evaluate(() => window.flutter_inappwebview.callHandler('cache.get', 'probe.log.页'))
  assert.deepEqual(log.match(/(title|author) P\d+/g), [
    'title P1',
    'title P2',
    'author P3',
    'author P1',
  ])
  await scope.click()
  await panel.getByText('书名', { exact: true }).click()
  const sort = view.getByRole('button', { name: '排序，最近更新' })
  await sort.click()
  await panel.getByText('字数最多').waitFor()
  await keyword.evaluate(el => el.ownerDocument.querySelector('dialog[open]').getAnimations().map(animation => animation.finish()))
  await page.mouse.click((await sort.boundingBox()).x + 5, (await keyword.boundingBox()).y + 2)
  await panel.waitFor({ state: 'hidden' })
  await sort.waitFor()
  await sort.click()
  await panel.getByText('字数最多').click()
  await view.getByRole('button', { name: '移除排序：字数最多' }).click()
  await sort.waitFor()
})

test('搜索历史、慢详情互斥和独立搜索恢复', async (t) => {
  const { page, host, view, size, keyword } = await workbench(t)
  await view.getByText('已加载 8 本').waitFor()
  await keyword.fill('草稿')
  assert.equal(await view.getByText('读取搜索历史失败').count(), 0)
  await view.getByLabel('清除关键词').click()
  assert.equal(await keyword.inputValue(), '')
  await keyword.blur()
  const simulator = host.locator('body')
  await simulator.evaluate(() => {
    const bridge = window.flutter_inappwebview
    window.originalHandler = bridge.callHandler
    window.opens = 0
    bridge.callHandler = (name, ...args) => {
      if (name === 'addbook') {
        window.opens++
        return new Promise((_, reject) => {
          window.failOpen = () => reject(new Error('offline'))
        })
      }
      if (name === 'cache.set' && args[0] === 'qysg.browse.history')
        return Promise.reject(new Error('offline'))
      return window.originalHandler(name, ...args)
    }
  })
  await view.locator('[data-book]').first().dblclick()
  await view.getByText('正在打开书籍…').waitFor()
  assert.equal(await simulator.evaluate(() => window.opens), 1)
  await simulator.evaluate(() => window.failOpen())
  await view.getByText('打开书籍失败，请重试').waitFor()
  await keyword.fill('云海')
  await keyword.press('Enter')
  await view.getByText('搜索记录仅在本页有效').waitFor()
  assert.equal(await keyword.evaluate(el => document.activeElement === el), false)
  await keyword.fill('另一份草稿')
  await view.getByText('书名 · 云海').waitFor()
  await view.getByRole('heading').first().click()
  await view.getByText('清空历史').waitFor({ state: 'hidden' })
  await keyword.focus()
  await view.getByText('书名 · 云海').click()
  assert.equal(await keyword.inputValue(), '云海')
  await view.getByLabel('清除关键词').click()
  await simulator.evaluate(() => {
    window.flutter_inappwebview.callHandler = window.originalHandler
  })
  await view.getByText('已加载 8 本').waitFor()
  const intro = await view.locator('article p').first().boundingBox()
  await page.mouse.click(intro.x + 10, intro.y + 8)
  await host.locator('#message').getByText('云海来信').waitFor()
  await host.locator('#message button').click()
  await view.getByLabel('搜索作者江远').first().click()
  await keyword.press('Enter')
  await view.getByRole('button', { name: '搜索范围，作者' }).click()
  await view.getByRole('dialog').getByText('书名', { exact: true }).click()
  await view.getByText('没有找到书籍').waitFor()
  await keyword.focus()
  await view.getByText('作者 · 江远').click()
  await view.getByText('已加载 8 本').waitFor()
  await size.selectOption('320')
  await host.locator('#screens').selectOption({ label: '独立搜索' })
  await view.getByRole('heading', { name: '独立搜索' }).waitFor()
  await view.getByText('加载更多').click()
  await view.getByText('已加载 16 本').waitFor()
  await keyword.evaluate(() => window.scrollTo(0, 650))
  await keyword.fill('云海')
  await keyword.press('Enter')
  await view.getByText('已全部加载').waitFor()
  await view.getByLabel('清除关键词').click()
  await view.getByText('已加载 16 本').waitFor()
  const restored = await keyword.evaluate(() => new Promise(resolve => requestAnimationFrame(() => resolve(window.scrollY))))
  assert.ok(Math.abs(restored - 650) < 2, `恢复位置 ${restored}`)
})

test('组件主题、慢桥接切换和控件状态', async (t) => {
  const { page, host, view, panel, size, keyword } = await workbench(t)
  await keyword.waitFor()
  await host.locator('#theme').selectOption('dark')
  assert.equal(await view.locator('html').evaluate(el => getComputedStyle(el).colorScheme), 'dark')
  await view.locator('html').evaluate((el) => {
    const style = document.createElement('style')
    style.textContent = ':root { --qysg-control-height: 42px }'
    el.append(style)
  })
  assert.equal(await keyword.evaluate(el => el.offsetHeight), 42)
  await size.selectOption('320')
  const simulator = host.locator('body')
  await simulator.evaluate(() => {
    const original = window.flutter_inappwebview.callHandler
    window.flutter_inappwebview.callHandler = async (name, ...args) => {
      if (name === 'base64encode') {
        await new Promise((resolve) => {
          window.finishEncoding = () => {
            window.flutter_inappwebview.callHandler = original
            resolve()
          }
          document.body.dataset.encoding = 'true'
        })
      }
      return original(name, ...args)
    }
  })
  await host.locator('#screens').selectOption({ label: '组件预览' })
  await host.locator('body[data-encoding]').waitFor()
  await simulator.evaluate(() => {
    window.finishEncoding()
    if (!document.querySelector('#screens').disabled)
      throw new Error('页面就绪前提前允许切换')
  })
  await view.getByText('原生搜索').waitFor()
  const picker = view.getByRole('button', { name: '排序，最近更新' })
  await picker.click()
  await page.keyboard.press('End')
  const longOption = panel.locator(':focus')
  assert.match(await longOption.textContent(), /未读作品/)
  assert.ok(await longOption.evaluate(el => el.scrollWidth <= el.clientWidth && getComputedStyle(el).textAlign === 'start'))
  await page.keyboard.press('Enter')
  const selected = view.getByRole('button', { name: /排序，按最近/ })
  await selected.click()
  assert.equal(await panel.locator(':focus').getAttribute('aria-pressed'), 'true')
  await panel.getByText('取消').click()
  const check = view.getByRole('checkbox', { name: '幻想' })
  assert.ok(await check.isChecked())
  assert.ok(await check.evaluate(el => getComputedStyle(el).accentColor === getComputedStyle(el.ownerDocument.querySelector('.qysg-link')).color))
  assert.ok(await view.getByRole('radio', { name: '瀑布流' }).isDisabled())
  await view.getByRole('slider').press('ArrowRight')
  assert.equal(await view.getByRole('progressbar').evaluate(el => el.value), 66)
  await view.getByText('阅读位置').click()
  await view.getByText('第一章 · 来信，已读 66%').waitFor()
  await view.locator('[name=query]').fill('')
  await view.getByText('原生搜索').click()
  await view.getByRole('alert').waitFor()
  await view.getByText('重置', { exact: true }).click()
  await picker.waitFor()
  assert.equal(await view.getByRole('progressbar').evaluate(el => el.value), 65)
  await view.getByText('内容展示').click()
  const longTitle = view.locator('[data-book]').nth(1)
  assert.ok(await longTitle.evaluate(el => el.scrollWidth > el.clientWidth && el.offsetHeight <= Math.ceil(Number.parseFloat(getComputedStyle(el).lineHeight))))
  const longAuthor = view.locator('[aria-label^=搜索作者]').nth(1)
  assert.ok(await longAuthor.evaluate(el => el.scrollWidth > el.clientWidth && el.nextElementSibling.scrollWidth <= el.nextElementSibling.clientWidth))
  const progress = view.getByText('已读 65%', { exact: true })
  assert.ok(await progress.evaluate(el => el.offsetTop === el.previousElementSibling.offsetTop))
  assert.ok(await progress.evaluate(el => el.closest('article').offsetHeight <= 116))
  const position = await progress.boundingBox()
  await page.mouse.click(position.x + 5, position.y + 5)
  await host.locator('#message').getByText('云海来信').waitFor()
  await host.locator('#message button').click()
  await view.getByText('交互反馈').click()
  await view.getByText('操作菜单').click()
  await view.getByText('日间阅读').click()
  await view.getByText('已选择日间阅读').waitFor()
  assert.equal(await view.locator('html').evaluate(el => el.scrollWidth), 320)
})

async function assertRight(button) {
  await button.waitFor()
  const gap = await button.evaluate((el) => {
    const card = el.closest('article')
    const edge = card.getBoundingClientRect().right - Number.parseFloat(getComputedStyle(card).paddingRight)
    return edge - el.getBoundingClientRect().right
  })
  assert.ok(Math.abs(gap) < 2, `操作距右边缘 ${gap}px`)
}

test('评论和回复的折叠位置、评分与图片', async (t) => {
  const { page, host, view, panel, size } = await workbench(t)
  await size.selectOption('320')
  await host.locator('#screens').selectOption({ label: '评论社区' })
  const expandReplies = view.getByRole('button', { name: '展开 3 条回复' })
  await assertRight(expandReplies)
  const stars = view.getByRole('img', { name: '评分 4.5 分，满分 5 分' })
  const fill = await stars.evaluate((el) => {
    const filled = el.querySelector('[style]')
    return filled.getBoundingClientRect().width / filled.parentElement.getBoundingClientRect().width
  })
  assert.ok(Math.abs(fill - 0.9) < 0.01)
  await host.locator('#theme').selectOption('dark')
  const darkColor = await stars.evaluate(el => getComputedStyle(el).color)
  await host.locator('#theme').selectOption('light')
  assert.notEqual(await stars.evaluate(el => getComputedStyle(el).color), darkColor)
  await expandReplies.click()
  const replies = view.locator('article article')
  await replies.nth(2).waitFor()
  assert.equal(await replies.count(), 3)
  const collapse = view.getByRole('button', { name: '收起回复' })
  const last = await replies.last().boundingBox()
  await assertRight(collapse)
  assert.ok((await collapse.boundingBox()).y >= last.y + last.height)
  await collapse.click()
  await replies.first().waitFor({ state: 'hidden' })
  await assertRight(expandReplies)
  await view.getByRole('button', { name: '放大评论图片' }).click()
  await panel.getByRole('button', { name: '关闭大图' }).click()
  const long = view.getByRole('button', { name: '展开 1 条回复' })
  const full = view.getByRole('button', { name: '展开全文' })
  await assertRight(long)
  assert.ok(Math.abs((await full.boundingBox()).y - (await long.boundingBox()).y) < 2)
  assert.ok((await full.boundingBox()).x < (await long.boundingBox()).x)
  await long.click()
  await assertRight(full.first())
  const reply = view.locator('article article:visible')
  assert.equal(await reply.locator('p').evaluate(el => getComputedStyle(el).webkitLineClamp), '3')
  await reply.getByText('展开全文').click()
  await assertRight(reply.getByText('收起全文'))
  await collapse.click()
  assert.equal(await view.locator('html').evaluate(el => el.scrollWidth), 320)
  await view.getByText('章评', { exact: true }).click()
  await assertRight(full)
  const articles = view.locator('article:visible')
  assert.equal(await articles.filter({ hasText: '第二章的重逢' }).locator('p').evaluate(el => getComputedStyle(el).webkitLineClamp), '4')
  await page.setViewportSize({ width: 900, height: 400 })
  for (const [text, expand, fold] of [
    ['第二章的重逢', '展开全文', '收起全文'],
    ['家乡的老街', '展开 4 条回复', '收起回复'],
  ]) {
    const chapter = articles.filter({ hasText: text })
    await chapter.getByText(expand).click()
    const button = chapter.getByText(fold)
    await assertRight(button)
    await button.evaluate(el => el.scrollIntoView({ block: 'end' }))
    assert.ok(await chapter.evaluate(el => el.getBoundingClientRect().top < 0))
    await button.click()
    await chapter.getByText(expand).waitFor()
    assert.ok(await chapter.evaluate((el) => {
      const top = el.getBoundingClientRect().top
      const tabs = document.querySelector('nav').getBoundingClientRect()
      return top >= tabs.bottom && top < innerHeight && window.scrollY + innerHeight < document.documentElement.scrollHeight
    }))
  }
})

test('能力探测默认离线，半屏手动对照书评，报告回读设置与页面结果', async (t) => {
  const { page, host, view, panel } = await workbench(t)
  const external = []
  page.on('request', (request) => {
    if (request.url().includes('alicesw'))
      external.push(request.url())
  })
  await page.locator('#source').selectOption('appprobe3')
  const screens = host.locator('#screens')
  await view.getByText('图文 · SDK').waitFor()
  const copy = view.getByRole('button', { name: '复制报告' })
  assert.equal(await copy.isDisabled(), true)
  await view.getByText('已保存本页结果').waitFor()
  assert.equal(await copy.isEnabled(), true)
  await screens.selectOption({ label: 'C 按钮半屏' })
  await view.getByRole('heading', { name: 'C 按钮半屏' }).waitFor()
  await view.getByText('已保存本页结果').waitFor()
  assert.equal(await view.getByText('SDK HTTP').count(), 0)
  await view.getByText('模拟书评请求').click()
  await view.getByText('SDK HTTP').waitFor()
  await view.getByText('已保存本页结果').waitFor()
  await screens.selectOption({ label: '设置回传' })
  await view.locator('[name=sample]').click()
  await panel.locator('[value=乙]').click()
  await host.locator('#save').click()
  await host.locator('#message button').click()
  await screens.selectOption({ label: '查看报告' })
  const report = view.locator('pre')
  await report.filter({ hasText: '设置回读 · 乙' }).waitFor()
  assert.match(await report.textContent(), /【异常与限制】[\s\S]*【入口结果】[\s\S]*SDK HTTP +通过 · 200 · 1 条主评/)
  assert.deepEqual(external, [])
})

test('真实书源的场景回放、设置、评论和热更新', async (t) => {
  const { page, host, view, panel } = await workbench(t)
  const scenes = page.locator('#scenes')
  const run = page.locator('#run')
  const output = page.locator('pre')
  assert.match(await scenes.inputValue(), /^playground\/uiprobe\//)
  await run.click()
  await output.getByText('"status": "success"').waitFor()
  await page.locator('#source').selectOption('alicesw')
  assert.match(await page.locator('#scenes').inputValue(), /^sources\/alicesw\//)
  await page.evaluate(() => {
    const request = window.fetch
    window.fetch = (url, ...args) => {
      if (!String(url).startsWith('/scenarios?'))
        return request(url, ...args)
      return new Promise((resolve) => {
        window.finishReplay = () => resolve(Response.json({ status: 'stale' }))
        window.fetch = request
      })
    }
  })
  await run.click()
  await scenes.selectOption({ index: 1 })
  assert.equal(await output.textContent(), '')
  assert.ok(await run.isEnabled())
  await page.evaluate(async () => {
    window.finishReplay()
    await new Promise(resolve => requestAnimationFrame(resolve))
  })
  assert.equal(await output.textContent(), '')
  await run.click()
  await output.getByText('"status": "success"').waitFor()
  for (const mode of ['dev', 'artifact']) {
    if (mode === 'artifact') {
      await page.locator('#mode').selectOption(mode)
      await view.getByText('章评 #202').waitFor()
      await host.locator('#screens').selectOption({ label: '书源设置' })
    }
    const route = view.locator('[name=route]')
    await route.click({
      position: { x: 10, y: 20 },
    })
    const option = panel.locator('[aria-pressed]').nth(1)
    const expected = await option.evaluate(el => el.value)
    await option.click()
    await host.locator('#save').click()
    await host.locator('#message button').click()
    assert.equal(await route.evaluate(el => el.value), expected)
    // 调用记录只展示最近 30 项，在后续评论请求之前核对本次保存。
    await host.locator('#inspect').click()
    assert.match(await host.locator('output').textContent(), /cache\.set/)
    await host.locator('#message button').click()
    for (const label of ['书评', '章评']) {
      await host.locator('#screens').selectOption({ label })
      await view.getByText(label === '书评'
        ? '书评 #101'
        : '章评 #202').waitFor()
      await view.getByText('全部评论 · 2').waitFor()
      await view.getByText('展开 2 条回复').click()
      await view.getByText('重读才发现').waitFor()
      const more = view.getByText('查看更多回复')
      const fold = view.getByText('收起回复')
      assert.ok(Math.abs((await more.boundingBox()).y - (await fold.boundingBox()).y) < 2)
      await assertRight(fold)
      await more.click()
      await view.getByText('邮戳的日期也对上了。').waitFor()
      await assertRight(fold)
      await fold.click()
      await view.getByText('展开 2 条回复').click()
      await view.getByText('邮戳的日期也对上了。').waitFor()
      await assertRight(fold)
      await fold.click()
      await view.getByText('加载更多').click()
      await view.getByText('第 2 页').waitFor()
    }
    const response = host.locator('#response')
    await response.selectOption('empty')
    await view.getByText('暂无评论').waitFor()
    await response.selectOption('failed')
    await view.getByText('重试').waitFor()
    await response.selectOption('normal')
    await view.getByText('章评 #202').waitFor()
    await host.locator('#input').click()
    await host.locator('textarea').fill('{"kind":"chapter","id":"567"}')
    await host.locator('#apply').click()
    await view.getByText('章评 #567').waitFor()
    if (mode === 'dev') {
      await view.locator('main').evaluate((root) => {
        root.addEventListener('qysg:mount', () => {
          root.dataset.updated = 'true'
        }, { once: true })
      })
      server.watcher.emit('change', resolve('sources/src/alicesw/pages/comments.tsx'))
      await view.locator('main[data-updated=true]').waitFor()
      await view.getByText('章评 #567').waitFor()
    }
    await host.locator('#inspect').click()
    const calls = await host.locator('output').textContent()
    assert.match(calls, /startBrowserDpwithHtml/)
  }
})

test('发现页从真实动作切换榜单、标签与作者作品，PO18 搜索后还原筛选', async (t) => {
  const { page, host, view, panel } = await workbench(t)
  const source = page.locator('#source')
  await source.selectOption('alicesw')
  const screens = host.locator('#screens')
  await screens.selectOption({ label: '找书' })
  const button = name => view.getByRole('button', { name, exact: true })
  await view.getByText('共 2 本 · 已加载 1 本').waitFor()
  await button('筛选').click()
  for (const name of ['科幻', '冒险', '成长', '已完结'])
    await panel.getByText(name, { exact: true }).click()
  await button('确认').click()
  async function lastRequest() {
    await host.locator('#inspect').click()
    const log = await host.locator('output').textContent()
    await host.locator('#message button').click()
    return log.split('\n').filter(line => /^(?:GET|POST) /.test(line)).at(-1)
  }
  async function openBook(name, address) {
    await button(name).click()
    await host.locator('#message[open]').waitFor()
    assert.equal(await host.locator('output').textContent(), `打开书籍详情\n${address}`)
    await host.locator('#message button').click()
  }
  await button('云海来信').waitFor()
  assert.match(await lastRequest(), /tag=冒险&tag=成长.*category_id=25.*status=completed/)
  await button('移除标签：成长').click()
  await button('云海来信').waitFor()
  assert.match(await lastRequest(), /tag=冒险&page=1/)
  await host.locator('#size').selectOption('320')
  await button('筛选 3').click()
  for (const label of ['分类', '标签'])
    await panel.getByRole('group', { name: label }).getByText('纯爱', { exact: true }).click()
  for (const name of ['青梅竹马', '校园生活'])
    await panel.getByText(name, { exact: true }).click()
  await button('确认').click()
  assert.deepEqual(await view.locator('dl dt').allTextContents(), ['分类', '状态', '标签'])
  const category = button('移除分类：纯爱')
  const tag = button('移除标签：纯爱')
  assert.ok((await category.boundingBox()).y < (await tag.boundingBox()).y)
  const rows = await view.locator('dd button[aria-label^="移除标签"]').evaluateAll((chips) => {
    const starts = new Map()
    for (const chip of chips) {
      if (!starts.has(chip.offsetTop))
        starts.set(chip.offsetTop, chip.offsetLeft)
    }
    return Array.from(starts.values())
  })
  assert.ok(rows.length > 1 && rows.every(left => left === rows[0]))
  await tag.click()
  await category.waitFor()
  assert.equal(await tag.count(), 0)
  await button('清除筛选').click()
  assert.equal(await view.locator('dl dt').count(), 0)
  await host.locator('#size').selectOption('375')
  await button('作品榜').click()
  const boards = view.getByRole('group', { name: '榜单' })
  await host.locator('#size').selectOption('375')
  assert.ok(await boards.evaluate(el => el.scrollWidth === el.clientWidth))
  const first = view.locator('section[data-tab="books"] article').first()
  assert.ok(await first.evaluate(el => el.getBoundingClientRect().top <= 195))
  await host.locator('#size').selectOption('320')
  await button('字数榜').click()
  assert.ok(await boards.evaluate(el => el.scrollLeft > 0 && document.documentElement.scrollWidth === innerWidth))
  await host.locator('#size').selectOption('375')
  await button('筛选').click()
  await panel.getByText('科幻', { exact: true }).click()
  await button('确认').click()
  await button('收藏榜').click()
  await button('总榜').click()
  await button('云海来信').waitFor()
  assert.match(await lastRequest(), /blocks\/21\/books.*category_id=25&period=total/)
  await button('热度榜').click()
  await button('收藏榜').click()
  await button('云海来信').waitFor()
  assert.match(await lastRequest(), /blocks\/21\/books.*category_id=25&period=week/)
  await button('字数榜').click()
  await button('云海来信').waitFor()
  assert.match(await lastRequest(), /blocks\/22\/books.*category_id=25&zh=hans/)
  assert.equal(await button('总榜').count(), 0)
  await button('作者榜').click()
  const firstAuthor = view.getByRole('button', { name: /青山/ })
  await firstAuthor.waitFor()
  assert.match(await firstAuthor.textContent(), /25\.0%/)
  assert.match(await lastRequest(), /board=praise&period=30d/)
  await button('勤奋更新').click()
  await button('近 7 天').click()
  await button('新作者').click()
  await button('粉丝最多').click()
  await view.getByRole('button', { name: /青山/ }).waitFor()
  assert.match(await lastRequest(), /board=followers&period=30d/)
  await button('新作者').click()
  await button('近 180 天').click()
  await button('加载更多').click()
  const lastAuthor = view.getByRole('button', { name: /作者21/ })
  await lastAuthor.scrollIntoViewIfNeeded()
  const position = await lastAuthor.evaluate(() => window.scrollY)
  assert.ok(position > 0)
  await lastAuthor.click()
  const back = button('‹ 返回作者榜')
  await back.waitFor()
  assert.equal(await back.evaluate(() => window.scrollY), 0)
  await button('作者21作品').waitFor()
  assert.match(await lastRequest(), /author_id=62/)
  await openBook('作者21作品', 'https://www.alicesw.com/books/6901')
  await back.click()
  await lastAuthor.waitFor()
  assert.equal(await lastAuthor.evaluate(() => window.scrollY), position)
  await button('刷新').click()
  await lastAuthor.waitFor({ state: 'detached' })
  assert.match(await lastRequest(), /board=new&period=180d&page=1&/)
  await firstAuthor.click()
  await button('青山作品').waitFor()
  assert.match(await lastRequest(), /author_id=42/)
  await openBook('青山作品', 'https://www.alicesw.com/books/4901')
  await button('‹ 返回作者榜').click()
  await source.selectOption('po18x')
  await button('云海来信').waitFor()
  assert.equal(await lastRequest(), 'GET /sort/0_0_0_lastupdate_1.html')
  await button('筛选').click()
  await panel.getByText('古言', { exact: true }).click()
  await panel.getByText('50–100 万').click()
  await button('确认').click()
  await button('云海来信').waitFor()
  assert.equal(await lastRequest(), 'GET /sort/9_3_0_lastupdate_1.html')
  await button('搜索作者青山').click()
  await button('青山作品').waitFor()
  await button('清除关键词').click()
  await button('移除分类：古言').waitFor()
  await openBook('云海来信', 'https://www.po18dd.com/info/7.html')
})

test('要撸小说精选切换、作者返回与完本翻页使用主站', async (t) => {
  const { page, host, view, panel, keyword } = await workbench(t)
  await page.locator('#source').selectOption('yaoluku')
  const button = name => view.getByRole('button', { name, exact: true })
  await button('云海来信').waitFor()
  await button('分类推荐').click()
  await button('江上月').waitFor()
  await button('搜索作者青山').click()
  await button('山中来信').waitFor()
  await button('‹ 返回').click()
  await button('江上月').waitFor()
  await button('找书').click()
  await button('筛选').click()
  await panel.getByText('穿越历史', { exact: true }).click()
  await panel.getByText('已完本', { exact: true }).click()
  await button('确认').click()
  await button('加载更多').click()
  await button('江上月').waitFor()
  await keyword.fill('青山')
  await keyword.press('Enter')
  await button('山中来信').waitFor()
  await button('清除关键词').click()
  await button('移除分类：穿越历史').waitFor()
  await host.locator('#inspect').click()
  const log = await host.locator('output').textContent()
  assert.match(log, /GET \/quanben\/sort\/5\/2\//)
  assert.match(log, /POST \/search\//)
})

test('疯情书库组合找书、搜索排序、周期榜和关联作品走实际页面', async (t) => {
  const { page, host, view, panel, keyword } = await workbench(t)
  await page.locator('#source').selectOption('fqsk')
  const button = name => view.getByRole('button', { name, exact: true })
  async function checkRequest(name, pattern) {
    await button(name).waitFor()
    await host.locator('#inspect').click()
    const log = await host.locator('output').textContent()
    await host.locator('#message button').click()
    assert.match(log.split('\n').filter(line => line.startsWith('GET ')).at(-1), pattern)
  }
  await checkRequest('云海来信', /catId=-1&size=-1&isFinish=-1&updT=-1&orderBy=update/)
  await button('加载更多').click()
  await checkRequest('江上月', /pageNum=2&/)
  assert.equal(await button('云海来信').count(), 1)
  assert.equal(await button('加载更多').count(), 0)
  await button('筛选').click()
  for (const label of ['仙侠', '30–50 万', '已完结', '七日内'])
    await panel.getByText(label, { exact: true }).click()
  await button('确认').click()
  await checkRequest('云海来信', /catId=xianxia&size=50&isFinish=1&updT=7&orderBy=update/)
  await keyword.fill('青山')
  await keyword.press('Enter')
  await checkRequest('云海续篇', /searchword=青山&page=1&ob=3/)
  await button('排序，更新').click()
  await panel.getByText('点击', { exact: true }).click()
  await checkRequest('云海续篇', /searchword=青山&page=1&ob=17/)
  await button('加载更多').click()
  await checkRequest('山中来信', /searchword=青山&page=2&ob=17/)
  assert.equal(await button('云海续篇').count(), 1)
  assert.equal(await button('加载更多').count(), 0)
  await button('清除关键词').click()
  await checkRequest('云海来信', /catId=xianxia&size=50&isFinish=1&updT=7&orderBy=click/)
  await button('作品榜').click()
  await checkRequest('云海来信', /ranking.php\?t=click/)
  await button('周榜').click()
  await checkRequest('周榜作品', /toplist.html/)
  assert.equal(await view.locator('article strong').first().textContent(), '1')
  await button('月榜').click()
  await checkRequest('月榜作品', /toplist.html/)
  await button('新书榜').click()
  await checkRequest('云海来信', /ranking.php\?t=newbook/)
  assert.equal(await button('月榜').count(), 0)
  await button('字数榜').click()
  await checkRequest('云海来信', /ranking.php\?t=totalword/)
  const screens = host.locator('#screens')
  await screens.selectOption({ label: '仙侠分类' })
  await checkRequest('移除分类：仙侠', /catId=xianxia&/)
  await button('移除分类：仙侠').click()
  await checkRequest('云海来信', /catId=-1&/)
  await button('筛选').click()
  await panel.getByText('武侠', { exact: true }).click()
  await button('确认').click()
  await checkRequest('移除分类：武侠', /catId=wuxia&/)
  await button('清除筛选').click()
  await checkRequest('云海来信', /catId=-1&/)
  await button('筛选').click()
  await panel.getByText('言情', { exact: true }).click()
  await button('重置').click()
  assert.equal(await panel.getByText('全部', { exact: true }).getAttribute('aria-pressed'), 'true')
  await button('确认').click()
  await screens.selectOption({ label: '书源设置' })
  await view.locator('[name=route]').click({
    position: { x: 10, y: 20 },
  })
  await panel.locator('[aria-pressed]').nth(1).click()
  await host.locator('#save').click()
  await host.locator('#message[open]').waitFor()
  assert.match(await host.locator('output').textContent(), /02 备用线路，请重新打开找书或作品榜/)
  await host.locator('#message button').click()
  await host.locator('body').evaluate(() => {
    const reply = window.offlineFetch
    window.offlineFetch = (url, body) => {
      window.lastRelatedUrl = url
      return reply(url, body)
    }
  })
  await screens.selectOption({ label: '相关推荐' })
  await checkRequest('远山', /book-7\.html/)
  assert.equal(await host.locator('body').evaluate(() => window.lastRelatedUrl), 'https://fqbook.cc/book-7.html')
  await view.getByText('星河', { exact: true }).waitFor()
  await screens.selectOption({ label: '作者作品' })
  await checkRequest('云海续篇', /book-7\.html/)
  assert.equal(await button('远山').count(), 0)
  await view.locator('[data-book="https://aabook.xyz/book-7.html"]').click()
  await host.locator('#message[open]').waitFor()
  assert.equal(await host.locator('output').textContent(), '打开书籍详情\nhttps://aabook.xyz/book-7.html')
})
