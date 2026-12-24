import type { PageQuery, SourceContext } from '@oevery/qysg-source-kit'
import assert from 'node:assert/strict'
import { performance } from 'node:perf_hooks'
import process from 'node:process'
import { setImmediate } from 'node:timers/promises'
import { defineSource, extractChapters, readContent } from '@oevery/qysg-source-kit'
import { createRuntime } from '@oevery/qysg-source-kit/testing'
import { Window } from 'happy-dom'

const baseUrl = 'https://example.invalid/'
const samples = 21

function quantile(times: number[], ratio: number) {
  return Number(times[Math.ceil(times.length * ratio) - 1].toFixed(3))
}

async function benchmark(ctx: SourceContext) {
  async function measure<T>(name: string, html: string, extract: (page: PageQuery) => T, verify: (result: T) => void) {
    const build: number[] = []
    const read: number[] = []
    const total: number[] = []
    // 每轮构建新树，首次查询计入提取；预热、样本生成与校验均在计时外。
    for (let i = -3; i < samples; i++) {
      // 让上一轮 happy-dom 查询缓存的弱引用目标可以被回收。
      await setImmediate()
      const start = performance.now()
      const page = ctx.parsePage(html)
      const parsed = performance.now()
      const result = extract(page)
      const end = performance.now()
      verify(result)
      if (i >= 0) {
        build.push(parsed - start)
        read.push(end - parsed)
        total.push(end - start)
      }
    }
    build.sort((a, b) => a - b)
    read.sort((a, b) => a - b)
    total.sort((a, b) => a - b)
    return {
      name,
      buildP50: quantile(build, 0.5),
      buildP95: quantile(build, 0.95),
      extractP50: quantile(read, 0.5),
      extractP95: quantile(read, 0.95),
      totalP50: quantile(total, 0.5),
      totalP95: quantile(total, 0.95),
    }
  }

  const catalog = ['<nav><a href="/latest">最新章节</a></nav><main id="catalog">']
  const chapters: { name: string, chapterId: string, index: number }[] = []
  const titles = ['山雨', '长夜将明', '故人自远方归来', '一叶轻舟穿过千重山']
  for (let volume = 1; volume <= 100; volume++) {
    catalog.push(`<dl><dt>第${volume}卷</dt>`)
    for (let chapter = 1; chapter <= 100; chapter++) {
      const index = chapters.length
      const name = `第${index + 1}章 ${titles[index % titles.length]}`
      const path = `book/${volume}/${chapter}.html`
      const vip = volume > 10
        ? '<span>VIP</span>'
        : ''
      catalog.push(`<dd data-id="${index + 1}"><a href="/${path}">${name}</a>${vip}<time>12:30</time></dd>`)
      chapters.push({ name, chapterId: baseUrl + path, index })
    }
    catalog.push('</dl>')
  }
  catalog.push('</main><aside><dl><dd><a href="/other">推荐书籍</a></dd></dl></aside>')

  const content = ['<article id="content">']
  const expected = []
  const noise = '<span aria-hidden="true">干扰字</span>'
  const sentence = '山间的薄雾渐渐散去山脚下的小路通向远处的村庄'
  for (let i = 1; i <= 1000; i++) {
    const text = String.fromCharCode(0x4E00 + i) + sentence.repeat(5).slice(0, 99)
    const tag = i % 2
      ? 'p'
      : 'div'
    content.push(`<${tag}>${text.slice(0, 25)}${noise}<span><em>${text.slice(25, 50)}</em></span><br>${text.slice(50, 75)}${noise}${text.slice(75)}</${tag}>`)
    expected.push(`${text.slice(0, 50)}\r\n${text.slice(50)}`)
    if (i % 10 === 0) {
      content.push('<div class="ad"><a href="/promo">推广<img src="/ad.jpg"></a></div>')
      content.push(`<figure><img data-src="/images/${i}.jpg"></figure>`)
      expected.push(`<img src="${baseUrl}images/${i}.jpg" />`)
    }
  }
  content.push('</article><footer>推荐阅读</footer>')
  const expectedContent = expected.join('\r\n\r\n')
  assert.equal(expectedContent.replace(/<img [^>]+>|\s/g, '').length, 100_000)
  const head = '<!doctype html><html><head><title>离线阅读</title><style>p{margin:0}</style><script>void 0</script></head><body>'
  return [
    await measure(
      '10000 章目录',
      `${head + catalog.join('')}</body></html>`,
      page => extractChapters(ctx, page, {
        baseUrl,
        container: '#catalog',
        items: '#catalog dd a',
        validation: 'named-items',
      }),
      (rows) => {
        assert.equal(rows.length, chapters.length)
        rows.forEach(({ name, chapterId, index }, i) => {
          assert.deepEqual({ name, chapterId, index }, chapters[i])
        })
      },
    ),
    await measure(
      '十万字图文正文',
      `${head + content.join('')}</body></html>`,
      page => readContent(ctx, page, '#content', { baseUrl, sanitize: true, exclude: '[aria-hidden="true"]' }),
      text => assert.equal(text, expectedContent),
    ),
  ]
}

async function main() {
  const dom = new Window()
  try {
    const document = dom.document as unknown as Document
    const source = defineSource({
      id: 'benchmark',
      name: '解析基准',
      url: baseUrl,
      operations: {
        async getHelp(ctx) {
          return JSON.stringify(await benchmark(ctx))
        },
      },
    })
    const runtime = createRuntime(source, {
      document,
      transport: {
        async request() { throw new Error('仅使用本地样本') },
      },
    })
    process.stdout.write(`${await runtime.execute('getHelp')}\n`)
  }
  finally {
    await dom.happyDOM.close()
  }
}

void main()
