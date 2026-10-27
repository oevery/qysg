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
    'import { defineSource } from \'#src/core/source\'',
    'import { resolveUrl } from \'#src/core/parsing\'',
    '',
    `const baseUrl = ${JSON.stringify(baseUrl)}`,
    '',
    'export default defineSource({',
    ...Object.entries(metadata).map(([key, value]) => `  ${key}: ${JSON.stringify(value)},`),
    '  operations: {',
    '    async search(ctx, key, page) {',
    '      // TODO: 根据实际接口与页面完成解析，然后移除 implementation.todo 检查。',
  ]
  if (searchMethod === 'POST') {
    lines.push('      const res = await ctx.http.post(resolveUrl(baseUrl, \'/search\'), { headers: { \'Content-Type\': \'application/x-www-form-urlencoded\' }, body: \'keyword=\' + encodeURIComponent(key) })')
    lines.push('      ctx.parsePage(res.data, 0)')
  }
  else {
    lines.push('      await ctx.fetchPage(resolveUrl(baseUrl, \'/search?q=\' + encodeURIComponent(key) + \'&page=\' + page), 0)')
  }
  lines.push('      ctx.require(false, \'implementation.todo\')', '      return []', '    },')
  for (const [operation, argument, statement, debug] of [['info', 'bookUrl', 'throw new Error("TODO: info")', 1], ['chapter', 'tocUrl', 'return []', 2], ['content', 'url', 'return \'\'', 3]]) {
    lines.push(`    async ${operation}(ctx, ${argument}) {`, `      await ctx.fetchPage(${argument}, ${debug})`, '      ctx.require(false, \'implementation.todo\')', `      ${statement}`, '    },')
  }
  if (hasFind) {
    lines.push('    async getfinds() { return [{ title: \'分类\', url: \'\' }, { title: \'分类一\', url: baseUrl + \'/list/1/{{page}}/\', type: 0 as const }, { title: \'分类二\', url: baseUrl + \'/list/2/{{page}}/\', type: 0 as const }] },')
    lines.push('    async find(ctx, url, page) {', '      await ctx.fetchPage(url.replace(\'{{page}}\', String(page)))', '      ctx.require(false, \'implementation.todo\')', '      return []', '    },')
  }
  if (hasLogin) {
    lines.push('    async getloginurl(ctx) { const cookies = await ctx.cookie.get(baseUrl); return cookies && cookies.length > 50 ? baseUrl : resolveUrl(baseUrl, \'/login.html\') },')
    lines.push('    async login(ctx) { const res = await ctx.http.get(baseUrl); return res.data.includes(\'退出登录\') },')
  }
  lines.push('  },', '})', '')
  return lines.join('\n')
}
