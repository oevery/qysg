/** 纯骨架与独占写入共用；交互只属于兼容入口。 */
import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import process from 'node:process'
import { createInterface } from 'node:readline/promises'
import { SOURCES_DIR } from './paths'

export async function newSource(id?: string) {
  if (!id)
    throw new Error('用法: pnpm new <id>')
  if (!/^[a-z\d]+$/i.test(id))
    throw new Error('id 只能包含字母和数字')
  const targetPath = join(SOURCES_DIR, `${id}.ts`)
  if (existsSync(targetPath))
    throw new Error(`src/sources/${id}.ts 已存在`)
  const rl = createInterface({ input: process.stdin, output: process.stdout })
  try {
    async function ask(question: string, defaultValue = ''): Promise<string> {
      const hint = defaultValue ? ` (${defaultValue})` : ''
      const answer = (await rl.question(`${question}${hint}: `)).trim()
      return answer || defaultValue
    }

    async function confirm(question: string, defaultValue = false): Promise<boolean> {
      const hint = defaultValue ? 'Y/n' : 'y/N'
      const answer = (await rl.question(`${question} [${hint}]: `)).trim().toLowerCase()
      if (!answer)
        return defaultValue
      return answer === 'y' || answer === 'yes'
    }
    console.log(`\n创建新书源: ${id}\n`)

    const name = await ask('书源名称')
    const url = await ask('网站 URL（如 https://example.com）')
    const hasLogin = await confirm('需要登录功能？')
    const hasFind = await confirm('需要发现页？', true)
    const searchMethod = (await ask('搜索请求方式 GET/POST', 'GET')).toUpperCase() as 'GET' | 'POST'

    const baseUrl = url.replace(/\/+$/, '')

    writeSource({
      id,
      name,
      baseUrl,
      hasLogin,
      hasFind,
      searchMethod,
    })

    console.log(`\n✓ 已生成 src/sources/${id}.ts`)
    console.log('  请搜索 TODO 完成各方法的实现')
  }
  finally {
    rl.close()
  }
}

export interface TemplateOptions {
  id: string
  name: string
  baseUrl: string
  hasLogin: boolean
  hasFind: boolean
  searchMethod: 'GET' | 'POST'
}

export class GenerationError extends Error {
  constructor(readonly field: string) {
    super('无效的生成参数或目标文件已存在')
  }
}

export function writeSource(options: TemplateOptions, outputDir = SOURCES_DIR) {
  const content = generateTemplate(options)
  if (existsSync(outputDir) && readdirSync(outputDir).some(file => file.toLowerCase() === `${options.id}.ts`.toLowerCase()))
    throw new GenerationError('source.exists')
  mkdirSync(outputDir, { recursive: true })
  const path = resolve(outputDir, `${options.id}.ts`)
  writeFileSync(path, content, { encoding: 'utf8', flag: 'wx' })
  return path
}

export function generateTemplate(opts: TemplateOptions): string {
  if (!/^[a-z0-9]+$/i.test(opts.id) || opts.id.toLowerCase() === 'all')
    throw new GenerationError('source.id')
  if (typeof opts.name !== 'string' || !opts.name.trim())
    throw new GenerationError('source.name')
  try {
    if (!['https:', 'http:'].includes(new URL(opts.baseUrl).protocol))
      throw new Error('protocol')
  }
  catch { throw new GenerationError('source.url') }
  if (!['GET', 'POST'].includes(opts.searchMethod))
    throw new GenerationError('source.method')
  const { id, name, baseUrl, hasLogin, hasFind, searchMethod } = opts
  const metadata = {
    id,
    name,
    url: baseUrl,
    enabledLogin: hasLogin,
    enabledFind: hasFind,
    testSeeds: { search: { key: '我的', page: 1 }, info: `${baseUrl}/book/1/`, chapter: `${baseUrl}/book/1/`, content: `${baseUrl}/book/1/1.html`, ...(hasFind ? { find: `${baseUrl}/list/{{page}}/` } : {}) },
  }
  const lines = [
    `import { bookList, createBook, defineSource, extractChapters, ${hasFind ? 'findGroup, ' : ''}readContent, ${hasFind ? 'resolvePagination, ' : ''}resolveUrl } from '#src/source-kit/index'`,
    '',
    `const baseUrl = ${JSON.stringify(baseUrl)}`,
    '',
    'export default defineSource({',
    ...Object.entries(metadata).map(([key, value]) => `  ${key}: ${JSON.stringify(value, null, 2).replace(/\n/g, '\n  ')},`),
    '  operations: {',
    '    async search(ctx, key, pageNumber) {',
    '      // TODO: 根据实际接口与页面完成解析，然后移除 implementation.todo 检查。',
  ]
  if (searchMethod === 'POST') {
    lines.push(
      '      const { page: document } = await ctx.requestPage(resolveUrl(baseUrl, \'/search\'), {',
      '        method: \'post\',',
      '        debugType: \'list\',',
      '        headers: { \'Content-Type\': \'application/x-www-form-urlencoded\' },',
      '        body: \'keyword=\' + encodeURIComponent(key),',
      '      })',
    )
  }
  else {
    lines.push('      const document = await ctx.fetchPage(resolveUrl(baseUrl, \'/search?q=\' + encodeURIComponent(key) + \'&page=\' + pageNumber), \'list\')')
  }
  lines.push(
    '      ctx.require(false, \'implementation.todo\')',
    '      return bookList(ctx, document, (item) => {',
    '        const titleLink = item.find(\'a\')',
    '        return {',
    '          name: titleLink.text(),',
    '          bookUrl: titleLink.url(baseUrl),',
    '        }',
    '      }, {',
    '        container: \'.books\',',
    '        items: \'.book\',',
    '        containerField: \'search.list\',',
    '        invalid: \'error\',',
    '        itemField: \'search.book\',',
    '      })',
    '    },',
    '',
    '    async info(ctx, bookUrl) {',
    '      const document = await ctx.fetchPage(bookUrl, \'info\')',
    '      ctx.require(false, \'implementation.todo\')',
    '      // TODO: 确认详情页确实兼作目录后再保留 bookUrl 回退，否则改为实际目录地址。',
    '      const tocUrl = document.find(\'.toc a\').url(baseUrl) || bookUrl',
    '      const book = createBook({',
    '        bookUrl,',
    '        name: document.find(\'.title\').text(),',
    '        tocUrl,',
    '      })',
    '      ctx.require(book.name, \'book.name\')',
    '      ctx.require(book.tocUrl, \'book.tocUrl\')',
    '      return book',
    '    },',
    '',
    '    async chapter(ctx, tocUrl) {',
    '      const document = await ctx.fetchPage(tocUrl, \'chapter\')',
    '      ctx.require(false, \'implementation.todo\')',
    '      return extractChapters(ctx, document, {',
    '        baseUrl,',
    '        container: \'.chapters\',',
    '        items: \'.chapters a\',',
    '        validation: \'links\',',
    '      })',
    '    },',
    '',
    '    async content(ctx, url) {',
    '      const document = await ctx.fetchPage(url, \'content\')',
    '      ctx.require(false, \'implementation.todo\')',
    '      return readContent(ctx, document, \'.content\')',
    '    },',
  )
  if (hasFind) {
    lines.push(
      '',
      '    async getfinds() {',
      '      return findGroup(\'分类\', [',
      '        [\'分类一\', baseUrl + \'/list/1/{{page}}/\'],',
      '        [\'分类二\', baseUrl + \'/list/2/{{page}}/\'],',
      '      ])',
      '    },',
      '',
      '    async find(ctx, url, pageNumber) {',
      '      const document = await ctx.fetchPage(resolvePagination(url, pageNumber))',
      '      ctx.require(false, \'implementation.todo\')',
      '      return bookList(ctx, document, (item) => {',
      '        const titleLink = item.find(\'a\')',
      '        const bookUrl = titleLink.url(baseUrl)',
      '        return {',
      '          bookUrl,',
      '          name: titleLink.text(),',
      '          tocUrl: bookUrl,',
      '        }',
      '      }, {',
      '        container: \'.books\',',
      '        items: \'.book\',',
      '        containerField: \'find.list\',',
      '        invalid: \'error\',',
      '        itemField: \'find.book\',',
      '      })',
      '    },',
    )
  }
  if (hasLogin) {
    lines.push(
      '',
      '    async getloginurl(ctx) {',
      '      ctx.require(false, \'implementation.todo\')',
      '      return resolveUrl(baseUrl, \'/login.html\')',
      '    },',
      '',
      '    async login(ctx) {',
      '      ctx.require(false, \'implementation.todo\')',
      '      return false',
      '    },',
    )
  }
  lines.push('  },', '})', '')
  return lines.join('\n')
}
