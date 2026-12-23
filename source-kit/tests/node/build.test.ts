// @vitest-environment node

import { Buffer } from 'node:buffer'
import { createHash } from 'node:crypto'
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, readlinkSync, realpathSync, renameSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createContext, runInContext } from 'node:vm'
import { previewSources } from '@oevery/qysg-source-kit/vite'
import { Window } from 'happy-dom'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { runNode } from './process'
import { copyTestProject, temporaryDirectories } from './project'

const projects = temporaryDirectories('qysg-build-test-')
const fixtures = temporaryDirectories('qysg-build-fixture-')
const buildTimeout = 20000
let previousOutput: string

afterEach(() => projects.cleanup())
afterAll(() => fixtures.cleanup())

function source(id: string, overrides: Record<string, unknown> = {}) {
  return `import { defineSource } from '@oevery/qysg-source-kit'
export default defineSource({
  ...${JSON.stringify({
    id,
    name: id,
    url: `https://${id}.example/`,
    ...overrides,
  })},
  operations: { async search() { throw new Error('构建不能执行源操作') } },
})
`
}

function sandbox({ previous = true, directories = projects } = {}) {
  const project = directories.create()
  copyTestProject(project, [
    'src',
    'qysg.config.ts',
    'package.json',
    'tsconfig.json',
  ], true)
  rmSync(join(project, 'src'), { recursive: true })
  mkdirSync(join(project, 'src'))
  writeFileSync(join(project, 'src', 'alpha.ts'), source('alpha'))
  writeFileSync(join(project, 'src', 'beta.ts'), source('beta'))

  const output = join(project, 'dist')
  if (previous)
    cpSync(previousOutput, output, { recursive: true })

  return { project, output }
}

function fingerprint(dir: string) {
  const hash = createHash('sha256')
  function visit(path: string, relative = '') {
    for (const item of readdirSync(path, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const name = `${relative}/${item.name}`
      hash.update(name)
      if (item.isDirectory())
        visit(join(path, item.name), name)
      else if (item.isSymbolicLink())
        hash.update(readlinkSync(join(path, item.name)))
      else
        hash.update(readFileSync(join(path, item.name)))
    }
  }
  visit(dir)
  return hash.digest('hex')
}

function sharedInputs(project: string) {
  const shared = projects.create()
  cpSync(join(project, 'kit', 'src', 'core'), join(shared, 'src', 'core'), { recursive: true })
  cpSync(join(project, 'kit', 'src', 'types'), join(shared, 'src', 'types'), { recursive: true })
  cpSync(join(project, 'package.json'), join(shared, 'package.json'))
  symlinkSync(join(project, 'node_modules'), join(shared, 'node_modules'), 'dir')
  return shared
}

function build(project: string, options: { args?: string[], fault?: 'write' | 'backup' | 'switch' | 'rollback' | 'corrupt' | 'cleanup' } = {}) {
  const imports = ['--import', 'tsx']
  if (options.fault) {
    const preload = join(project, 'fault.mjs')
    writeFileSync(preload, `
import fs from 'node:fs';
import { basename } from 'node:path';
import { syncBuiltinESMExports } from 'node:module';
const fault = ${JSON.stringify(options.fault)};
const write = fs.writeFileSync;
const rename = fs.renameSync;
const remove = fs.rmSync;
fs.writeFileSync = function(path, ...args) {
  if (fault === 'write' && String(path).endsWith('/candidate/html/beta.html'))
    throw new Error('injected candidate write failure');
  if (fault === 'corrupt' && String(path).endsWith('/candidate/json/all.json'))
    return write.call(this, path, '[]');
  return write.call(this, path, ...args);
};
fs.renameSync = function(from, to) {
  if (fault === 'backup' && basename(String(to)) === 'previous')
    throw new Error('injected output backup failure');
  if ((fault === 'switch' || fault === 'rollback') && basename(String(to)) === 'dist'
    && (basename(String(from)) === 'candidate' || (fault === 'rollback' && basename(String(from)) === 'previous')))
    throw new Error('injected output switch failure');
  return rename.call(this, from, to);
};
fs.rmSync = function(path, ...args) {
  if (fault === 'cleanup' && basename(String(path)).startsWith('.dist-build-'))
    throw new Error('injected cleanup failure');
  return remove.call(this, path, ...args);
};
syncBuiltinESMExports();
`)
    imports.push('--import', preload)
  }
  const result = runNode([
    ...imports,
    'node_modules/@oevery/qysg-source-kit/bin/qysg.mjs',
    'build',
    ...options.args ?? [],
  ], project, buildTimeout)
  return { status: result.status, log: `${result.stdout}${result.stderr}` }
}

describe('真实构建入口的产物完整性', { timeout: buildTimeout + 5000 }, () => {
  beforeAll(() => {
    const { project, output } = sandbox({ previous: false, directories: fixtures })
    const initial = build(project)
    expect(initial.status, initial.log).toBe(0)
    writeFileSync(join(output, 'obsolete.txt'), '成功时应移除，失败时应保留')
    previousOutput = output
  }, buildTimeout + 5000)

  it('混合发现单文件和目录入口，忽略辅助模块与更深层入口', () => {
    const { project, output } = sandbox()
    const src = join(project, 'src')
    mkdirSync(join(src, 'alpha'))
    renameSync(join(src, 'alpha.ts'), join(src, 'alpha/index.ts'))
    mkdirSync(join(src, 'shared/nested'), { recursive: true })
    for (const file of ['alpha/reader.ts', 'shared/nested/index.ts'])
      writeFileSync(join(src, file), 'throw new Error(\'误加载辅助模块\')')
    const result = build(project)
    expect(result.status, result.log).toBe(0)
    expect(readdirSync(join(output, 'html')).sort()).toEqual(['alpha.html', 'beta.html'])
  })

  it('文件和目录入口按 ID 忽略大小写判重，冲突时保留旧产物', () => {
    const { project, output } = sandbox()
    const previous = fingerprint(output)
    mkdirSync(join(project, 'src/Alpha'))
    writeFileSync(join(project, 'src/Alpha/index.ts'), source('Alpha'))
    const result = build(project)
    expect(result.status).toBe(1)
    expect(result.log).toContain('source.entry.conflict')
    expect(result.log).toContain('alpha.ts')
    expect(result.log).toContain('Alpha/index.ts')
    expect(fingerprint(output)).toBe(previous)
  })

  it.each([
    ['旧版发现操作', 'getfinds: async () => []', 'operations.getfinds，请使用 operations.getDiscoveryEntries'],
    ['原生保留导航函数', 'shouldOverrideUrlLoading: async () => false', 'operations.shouldOverrideUrlLoading，请使用 operations.shouldAllowNavigation'],
    ['非函数操作', 'getBook: false', 'operations.getBook'],
  ])('%s不能绕过构建校验，也不会替换现有产物', (_, operation, diagnostic) => {
    const { project, output } = sandbox()
    const previous = fingerprint(output)
    writeFileSync(join(project, 'src', 'alpha.ts'), `export default { id: 'alpha', name: 'alpha', url: 'https://alpha.example/', operations: { ${operation} } }`)
    const result = build(project)
    expect(result.status, result.log).toBe(1)
    expect(result.log).toContain(`alpha: ${diagnostic}`)
    expect(fingerprint(output)).toBe(previous)
  })

  it.each([
    ['内嵌种子', 'testSeeds，请使用 tests/seeds/alpha.ts'],
    ['前台页面导入种子', 'App 书源不能导入 tests/seeds'],
    ['直接导入种子', 'App 书源不能导入 tests/seeds'],
    ['通过符号链接导入种子', 'App 书源不能导入 tests/seeds'],
  ])('拒绝%s，保留旧产物', (kind, diagnostic) => {
    const { project, output } = sandbox()
    const previous = fingerprint(output)
    mkdirSync(join(project, 'tests/seeds'), { recursive: true })
    const seeds = join(project, 'tests/seeds/alpha.ts')
    writeFileSync(seeds, `export default { getBook: { bookUrl: 'https://private.example/not-for-release' } }`)
    const usesSeed = `import seeds from '../tests/seeds/alpha.ts'
export default { id: 'alpha', name: 'alpha', url: 'https://alpha.example/', operations: {
  async getHelp() { return seeds.getBook.bookUrl },
} }`
    if (kind === '前台页面导入种子') {
      writeFileSync(join(project, 'src/alpha.ts'), source('alpha', {
        pages: { library: './library.tsx' },
      }))
      writeFileSync(join(project, 'src/library.tsx'), `import seeds from '../tests/seeds/alpha.ts'
export default function Library() { return <p>{seeds.getBook.bookUrl}</p> }`)
    }
    else if (kind === '通过符号链接导入种子') {
      const shared = join(project, 'recording.ts')
      renameSync(seeds, shared)
      symlinkSync(shared, seeds)
      mkdirSync(join(project, 'src/alpha'))
      rmSync(join(project, 'src/alpha.ts'))
      writeFileSync(join(project, 'src/alpha/index.ts'), usesSeed.replace('../tests/', '../../tests/'))
    }
    else {
      writeFileSync(join(project, 'src', 'alpha.ts'), kind === '内嵌种子'
        ? source('alpha', { testSeeds: {} })
        : usesSeed)
    }
    const result = build(project)
    expect(result.status, result.log).toBe(1)
    expect(result.log).toContain(diagnostic)
    expect(fingerprint(output)).toBe(previous)
  })

  it('生成的 HTML 接通登录表单、筛选、浏览器、存储、拦截和媒体出口', async () => {
    const { project, output } = sandbox({ previous: false })
    writeFileSync(join(project, 'src', 'alpha.ts'), `import { contentImage, createBook, defineSource, find } from '@oevery/qysg-source-kit'
      const url = 'https://alpha.example/'
      const image = { url: url + 'cover.jpg', headers: { Referer: url }, imageDecode: true }
      export default defineSource({ id: 'alpha', name: 'alpha', url, enabledLogin: true, operations: {
        getLogin() {
          return { kind: 'form', fields: [{ name: '账号', type: 'text' }, { name: '验证', type: 'button', action: 'verify()' }] }
        },
        getSearchFilter: () => url + 'filter',
        getDiscoveryFilter(_ctx, input) {
          return input.url === url + 'list' ? 'data:text/html;base64,PGI+eDwvYj4=' : ''
        },
        shouldAllowNavigation(_ctx, input) {
          if (input.url === 'failure') throw new Error('private URL')
          return input.url === url
        },
        decryptImage(_ctx, { url: imageUrl, imageBase64 }) {
          if (imageUrl !== url + "cover.jpg,{'imageDecode':true}" || imageBase64 !== 'AAf/')
            throw new Error('private image')
          return Uint8Array.of(0, 7, 255)
        },
        async getBook(_ctx, { bookUrl }) {
          return createBook({
            bookUrl, name: '书', coverUrl: image, intro: { html: '<p>简介</p>' },
            type: '4', downloadUrls: url + 'download',
          })
        },
        async getContent() {
          return '同行' + contentImage({ url: 'dp:1', js: 'open()' }) + '\\r\\n' + contentImage(image)
        },
        async getDiscoveryEntries() {
          return [
            ...find.group('分组', [find.list('榜单', url + 'list')]),
            { kind: 'script', title: '操作', js: 'open()', width: 3 },
            { kind: 'webview', title: '网页', url, width: 1, intercept: true },
            { kind: 'webview', title: '默认网页', url },
          ]
        },
        async login(ctx) {
          const form = await ctx.cache.getLoginInfo()
          if (form?.account !== 'sample') return false
          await ctx.cache.set('session', 'valid')
          await ctx.cache.remove('stale')
          await ctx.cookie.set(url, 'a=1; b=2')
          if (await ctx.cookie.get(url) !== 'a=1; b=2') return false
          await ctx.cookie.setCookie(url, 'b', '2')
          if (await ctx.cookie.getCookie(url, 'b') !== '2') return false
          await ctx.cookie.remove(url)
          if (!await ctx.browser.open({ url, mimeType: 'text/plain' })) return false
          if (await ctx.browser.start({ url, title: '网页' }) !== '<p>浏览器</p>') return false
          await ctx.browser.start({ url, title: '拦截', headers: { Referer: url }, intercept: true })
          return await ctx.browser.load({
            url, script: 'read()', html: '<p>页面</p>', body: 'a=1',
            headers: { Referer: url }, capture: { kind: 'url', pattern: 'result' },
          }) === url + 'result'
        },
      } })
    `)
    writeFileSync(join(project, 'src', 'beta.ts'), `export default {
      id: 'beta', name: 'beta', url: 'https://beta.example/',
      operations: {
        async login(ctx) {
          await ctx.browser.start({ url: 'https://beta.example/', title: '拦截', intercept: true })
          return true
        },
        async getDiscoveryEntries() {
          return [{ kind: 'webview', title: '拦截', url: 'https://beta.example/', intercept: true }]
        },
      },
    }`)
    const result = build(project)
    expect(result.status, result.log).toBe(0)
    const calls: unknown[][] = []
    const diagnostics: string[] = []
    const url = 'https://alpha.example/'
    let loginInfo: string | null = '{"account":"sample"}'
    let failCookie = false
    const mount = (id: string) => {
      const html = readFileSync(join(output, 'html', `${id}.html`), 'utf8')
      const scope = createContext({
        setTimeout,
        clearTimeout,
        window: {
          flutter_inappwebview: {
            async callHandler(name: string, ...args: string[]) {
              if (name === 'log') {
                diagnostics.push(args[0])
                return
              }
              calls.push([name, ...args])
              switch (name) {
                case 'cache.get': return loginInfo
                case 'cookie.get': return 'a=1; b=2'
                case 'cookie.getCookie': return '2'
                case 'cookie.remove':
                  if (failCookie)
                    throw new Error('private cookie failure')
                  return null
                case 'openurl': return true
                case 'startBrowser': return '<p>浏览器</p>'
                case 'webview': return `${url}result`
                default: return null
              }
            },
          },
        },
      })
      runInContext(html.split('<script>')[1].split('</script>')[0], scope)
      return runInContext('window', scope)
    }

    const alpha = mount('alpha')
    expect(JSON.parse(await alpha.getloginurl())).toEqual([
      { name: '账号', type: 'text', action: '' },
      { name: '验证', type: 'button', action: 'verify()' },
    ])
    expect(alpha.getLogin).toBeUndefined()
    expect(await alpha.login()).toBe(true)
    expect(calls).toEqual([
      ['CookieJar', true],
      ['cache.get', 'LoginInfo'],
      ['cache.set', 'session', 'valid'],
      ['cache.remove', 'stale'],
      ['cookie.set', url, 'a=1; b=2'],
      ['cookie.get', url],
      ['cookie.setcookie', url, 'b', '2'],
      ['cookie.getCookie', url, 'b'],
      ['cookie.remove', url],
      ['openurl', url, 'text/plain'],
      ['startBrowser', url, '网页', '{}'],
      [
        'startBrowserWithShouldOverrideUrlLoading',
        url,
        '拦截',
        '{"Referer":"https://alpha.example/"}',
      ],
      [
        'webview',
        url,
        'read()',
        '<p>页面</p>',
        'a=1',
        '{"Referer":"https://alpha.example/"}',
        'result',
        '',
      ],
    ])
    expect(await alpha.filter()).toBe(`${url}filter`)
    expect(await alpha.findfilter(`${url}list`)).toBe('data:text/html;base64,PGI+eDwvYj4=')
    expect(await alpha.findfilter(`${url}other`)).toBe('')
    expect(await alpha.shouldOverrideUrlLoading(url)).toBe(true)
    expect(await alpha.shouldOverrideUrlLoading(`${url}other`)).toBe(false)
    const bytes = await alpha.imagedecrypt(`${url}cover.jpg,{'imageDecode':true}`, 'AAf/')
    expect(Array.isArray(bytes)).toBe(true)
    expect(bytes).toEqual([0, 7, 255])
    expect(JSON.parse(await alpha.info(`${url}book`))).toMatchObject({
      bookUrl: `${url}book`,
      intro: '@html: <p>简介</p>',
      coverUrl: `${url}cover.jpg,{"headers":{"Referer":"${url}"},"imageDecode":true}`,
      type: '4',
      downloadUrls: `${url}download`,
    })
    expect(await alpha.content('id')).toBe(`同行<img src="dp:1,{"js":"open()"}" />\r\n<img src="${url}cover.jpg,{"headers":{"Referer":"${url}"},"imageDecode":true}" />`)
    expect(JSON.parse(await alpha.getfinds())).toEqual([
      { title: '分组', url: '' },
      { title: '榜单', url: `${url}list`, type: 0 },
      {
        title: '操作',
        js: 'open()',
        type: 0,
        width: 3,
      },
      {
        title: '网页',
        url,
        type: 1,
        width: 1,
        useShouldOverrideUrlLoading: true,
      },
      { title: '默认网页', url, type: 1 },
    ])
    expect(alpha.decryptImage).toBeUndefined()
    expect(alpha.getSearchFilter).toBeUndefined()
    expect(diagnostics).toEqual([])

    loginInfo = ''
    expect(await alpha.login()).toBe(false)
    expect(diagnostics).toEqual([])
    loginInfo = 'private malformed data'
    expect(await alpha.login()).toBe(false)
    loginInfo = '{"account":"sample"}'
    failCookie = true
    expect(await alpha.login()).toBe(false)
    expect(await alpha.shouldOverrideUrlLoading('failure')).toBe(false)
    expect(await alpha.imagedecrypt('failure', 'AAf/')).toEqual([])

    const beta = mount('beta')
    expect(beta.filter).toBeUndefined()
    expect(beta.findfilter).toBeUndefined()
    expect(beta.imagedecrypt).toBeUndefined()
    expect(beta.shouldOverrideUrlLoading).toBeUndefined()
    calls.length = 0
    expect(await beta.login()).toBe(false)
    expect(calls).toEqual([])
    expect(await beta.getfinds()).toBe('[]')
    expect(calls).toEqual([])
    expect(diagnostics.map(item => JSON.parse(item))).toEqual([
      {
        sourceId: 'alpha',
        operation: 'login',
        code: 'parse',
        field: 'cache.getLoginInfo',
      },
      {
        sourceId: 'alpha',
        operation: 'login',
        code: 'transport',
        field: 'cookie.remove',
      },
      { sourceId: 'alpha', operation: 'shouldOverrideUrlLoading', code: 'parse' },
      { sourceId: 'alpha', operation: 'imagedecrypt', code: 'parse' },
      {
        sourceId: 'beta',
        operation: 'login',
        code: 'unsupported',
        field: 'operations.shouldAllowNavigation',
      },
      {
        sourceId: 'beta',
        operation: 'getfinds',
        code: 'unsupported',
        field: 'operations.shouldAllowNavigation',
      },
    ])
  })

  it('构建使用规范化后的托管地址，拒绝空查询串和片段且保留旧产物', async () => {
    const { project, output } = sandbox({ previous: false })
    const config = join(project, 'qysg.config.ts')
    writeFileSync(config, `export default { baseUrl: 'https:reader.example/library/' }`)
    const initial = build(project)
    expect(initial.status, initial.log).toBe(0)
    const [entry] = JSON.parse(readFileSync(join(output, 'json', 'alpha.json'), 'utf8'))
    expect(entry.html).toBe('https://reader.example/library/html/alpha.html')
    expect(readFileSync(join(output, 'html/alpha.html'), 'utf8')).toContain('href="../index.html"')
    const dom = new Window({
      settings: { enableJavaScriptEvaluation: false },
    })
    try {
      dom.document.write(readFileSync(join(output, 'index.html'), 'utf8'))
      expect(dom.document.querySelector('nav a')).toBeNull()
      expect(dom.document.querySelector('article a')?.getAttribute('href')).toBe('html/alpha.html')
      expect(dom.document.querySelector('header a')?.getAttribute('href')).toBe('https://reader.example/library/json/all.json')
    }
    finally {
      await dom.happyDOM.close()
    }

    const previous = fingerprint(output)
    for (const suffix of ['?', '#']) {
      writeFileSync(config, `export default { baseUrl: 'https://reader.example/library/${suffix}' }`)
      const result = build(project)
      expect(result.status).toBe(1)
      expect(result.log).toContain('config.baseUrl')
      expect(fingerprint(output)).toBe(previous)
    }
  }, 3 * buildTimeout + 5000)

  it('默认帮助和订阅均优先使用书源作者，缺省时继承项目作者', async () => {
    const { project, output } = sandbox({ previous: false })
    writeFileSync(join(project, 'src', 'alpha.ts'), source('alpha', { author: '独立作者' }))
    const result = build(project)
    expect(result.status, result.log).toBe(0)
    const { author, homepage } = JSON.parse(readFileSync(join(project, 'package.json'), 'utf8'))
    for (const [id, expectedAuthor] of [
      ['alpha', '独立作者'],
      ['beta', author],
    ]) {
      const [entry] = JSON.parse(readFileSync(join(output, 'json', `${id}.json`), 'utf8'))
      expect(entry.author).toBe(expectedAuthor)
      const html = readFileSync(join(output, 'html', `${id}.html`), 'utf8')
      const scope = createContext({
        window: new EventTarget(),
      })
      runInContext(html.split('<script>')[1].split('</script>')[0], scope)
      expect(await runInContext('window.gethelp()', scope)).toBe(`作者: ${expectedAuthor} | 主页: ${homepage}`)
    }
  })

  it('--project 的默认输出属于所选项目，并保留调用目录的 dist', () => {
    const { project, output } = sandbox()
    const caller = projects.create()
    mkdirSync(join(caller, 'dist'))
    writeFileSync(join(caller, 'dist', 'existing.txt'), '已有产物')
    const cli = join(project, 'node_modules/@oevery/qysg-source-kit/bin/qysg.mjs')
    const result = runNode([cli, '--project', project, 'build'], caller, buildTimeout)
    expect(result.status, `${result.stdout}${result.stderr}`).toBe(0)
    expect(readFileSync(join(caller, 'dist', 'existing.txt'), 'utf8')).toBe('已有产物')
    expect(existsSync(join(output, 'obsolete.txt'))).toBe(false)
    expect(existsSync(join(output, 'json/all.json'))).toBe(true)
  })

  it('元数据安全展示并逐字往返，完整替换旧输出且不发布 testSeeds', async () => {
    const { project, output } = sandbox()
    writeFileSync(join(project, 'qysg.config.ts'), `export default {
      baseUrl: 'https://reader.example/library/',
      homepage: 'https://reader.example',
      cleanUrls: true,
    }`)
    const special = `中文 & 双引号" 单引号'\n反斜杠\\ <img src=x onerror=alert(1)>`
    const metadata = {
      name: special,
      group: special,
      author: special,
      url: 'https://example.com/?a=1&b=2',
      enabled: false,
      enabledFind: false,
      enabledHelp: false,
      enabledLogin: true,
    }
    writeFileSync(join(project, 'src', 'alpha.ts'), source('alpha', metadata))
    mkdirSync(join(project, 'tests/seeds'), { recursive: true })
    writeFileSync(join(project, 'tests/seeds/alpha.ts'), `export default { getBook: { bookUrl: 'https://private.example/not-for-release' } }`)
    const result = build(project)
    expect(result.status, result.log).toBe(0)
    const single = readFileSync(join(output, 'json', 'alpha.json'), 'utf8')
    const expected = {
      bookSourceUrl: metadata.url,
      bookSourceName: special,
      bookSourceGroup: special,
      author: special,
      enabled: false,
      enabledExplore: false,
      help: false,
      login: true,
      html: 'https://reader.example/library/html/alpha',
    }
    const collection = readFileSync(join(output, 'json', 'all.json'), 'utf8')
    expect(JSON.parse(single)).toEqual([expected])
    const all = JSON.parse(collection)
    expect(single.trim()).toBe(JSON.stringify([all[0]]))
    expect(collection.trim()).toBe(JSON.stringify(all))
    expect(all).toHaveLength(2)
    expect(all[0]).toEqual(expected)
    expect(readdirSync(join(output, 'html')).sort()).toEqual(['alpha.html', 'beta.html'])
    expect(readdirSync(join(output, 'json')).sort()).toEqual(['all.json', 'alpha.json', 'beta.json'])
    expect(existsSync(join(output, 'obsolete.txt'))).toBe(false)
    expect(readdirSync(project).filter(name => name.startsWith('.dist-build-'))).toEqual([])
    for (const file of ['index.html', 'html/alpha.html']) {
      const html = readFileSync(join(output, file), 'utf8')
      expect(html).not.toContain('private.example')
      const dom = new Window({
        settings: { enableJavaScriptEvaluation: false },
      })
      try {
        dom.document.write(html)
        expect(dom.document.querySelector('img')).toBeNull()
        expect(dom.document.querySelector(file === 'index.html'
          ? 'h3'
          : 'h1')?.textContent).toContain(special)
        const nav = dom.document.querySelector('nav a')!
        if (file === 'index.html') {
          expect(nav.getAttribute('target')).toBe('_blank')
          expect(dom.document.querySelector('article a')?.getAttribute('href')).toBe('html/alpha')
        }
        else {
          expect(nav.getAttribute('href')).toBe('../')
        }
        const inputs = [
          ...dom.document.querySelectorAll('input'),
        ]
        expect(inputs.map(input => input.value)).toContain('https://reader.example/library/json/alpha.json')
        expect(inputs.map(input => input.value)).toContain('https://reader.example/library/json/all.json')
        const links = [
          ...dom.document.querySelectorAll('a[href$=".json"]'),
        ]
        expect(links.map(link => link.getAttribute('href'))).toEqual(inputs.map(input => input.value))
        expect(links.every(link => link.getAttribute('target') === '_blank')).toBe(true)
        expect(dom.document.body.textContent).toContain('Asia/Shanghai')
      }
      finally {
        await dom.happyDOM.close()
      }
    }
  })

  it.each(['index.html', 'html/alpha.html'])('%s 本地预览按文件名导航，复制发布地址并支持手动复制', async (file) => {
    const dom = new Window({
      url: `file:///preview/${file}`,
      settings: { enableJavaScriptEvaluation: false },
    })
    vi.useFakeTimers()
    try {
      dom.document.write(readFileSync(join(previousOutput, file), 'utf8'))
      const css = dom.document.querySelector('style')!.textContent
      expect(css).toContain('prefers-color-scheme')
      expect(Buffer.byteLength(css)).toBeLessThan(statSync(new URL('../../templates/page.css', import.meta.url)).size)
      const inputs = [
        ...dom.document.querySelectorAll('input'),
      ]
      const buttons = [
        ...dom.document.querySelectorAll('button'),
      ]
      const status = dom.document.querySelector('[role="status"]')!
      const copied: string[] = []
      const navigator = {
        clipboard: {
          async writeText(value: string) {
            copied.push(value)
          },
        },
      }
      const script = dom.document.querySelector('script[type="text/javascript"]')!.textContent
      expect(Buffer.byteLength(script)).toBeLessThan(statSync(new URL('../../templates/copy-links.js', import.meta.url)).size)
      runInContext(script, createContext({
        document: dom.document,
        navigator,
        setTimeout,
        clearTimeout,
      }))
      const home = file === 'index.html'
      const link = dom.document.querySelector(home ? 'article a' : 'nav a')!
      expect(link.getAttribute('href')).toBe(home ? 'html/alpha.html' : '../index.html')
      expect(dom.document.querySelector('header a')?.getAttribute('href')).toBe(inputs[0].value)
      for (const button of buttons) {
        button.click()
        await vi.advanceTimersByTimeAsync(0)
      }
      expect(copied).toEqual(inputs.map(input => input.value))
      expect(status.textContent).toBe('已复制导入链接')
      expect(inputs.every(input => input.hidden)).toBe(true)
      await vi.advanceTimersByTimeAsync(2000)
      buttons[0].click()
      expect(status.textContent).toBe('')
      await vi.advanceTimersByTimeAsync(1000)
      expect(status.textContent).toBe('已复制导入链接')
      await vi.advanceTimersByTimeAsync(1500)
      expect(status.textContent).toBe('')

      navigator.clipboard.writeText = async () => {
        throw new Error('permission denied')
      }
      buttons[0].click()
      await vi.advanceTimersByTimeAsync(0)
      expect(status.textContent).toContain('请手动复制')
      expect(inputs[0].nextElementSibling).toBe(status)
      expect(inputs[0].hidden).toBe(false)
      expect(dom.document.activeElement).toBe(inputs[0])
      expect(inputs[0].selectionStart).toBe(0)
      expect(inputs[0].selectionEnd).toBe(inputs[0].value.length)
      buttons[1].click()
      await vi.advanceTimersByTimeAsync(0)
      expect(inputs[1].nextElementSibling).toBe(status)
      await vi.advanceTimersByTimeAsync(6000)
      expect(status.textContent).toBe('')
    }
    finally {
      vi.useRealTimers()
      await dom.happyDOM.close()
    }
  })

  it('一个源无法打包时非零退出，保留上次完整输出', () => {
    const { project, output } = sandbox()
    writeFileSync(join(project, 'src', 'beta.ts'), `
import { readFileSync } from 'node:fs'
export default { id: 'beta', name: 'beta', url: 'https://beta.example/', search: async () => readFileSync('unused', 'utf8') }
`)
    const before = fingerprint(output)
    const result = build(project)
    expect(result.status, result.log).not.toBe(0)
    expect(result.log).toMatch(/beta\.ts/)
    expect(fingerprint(output)).toBe(before)
  })

  it.each([
    [
      '非法 ID',
      { id: '../escaped' },
      /id 只能/,
    ],
    [
      '保留 ID',
      { id: 'all' },
      /保留名 all/,
    ],
    [
      '重复 ID',
      { id: 'alpha' },
      /重复源 id/,
    ],
    [
      '大小写碰撞',
      { id: 'ALPHA' },
      /重复源 id/,
    ],
    [
      '文件身份不匹配',
      { id: 'gamma' },
      /身份校验 beta\.ts/,
    ],
    [
      '缺少名称',
      { name: '' },
      /name 必须/,
    ],
    [
      '非法布尔字段',
      { cookieJar: 'false' },
      /cookieJar 必须/,
    ],
    [
      '非法脚本字段',
      {
        scripts: [1],
      },
      /scripts 必须/,
    ],
  ] as const)('%s 在写入前失败并保留旧输出', (_, metadata, error) => {
    const { project, output } = sandbox()
    writeFileSync(join(project, 'src', 'beta.ts'), source('beta', metadata))
    const before = fingerprint(output)
    const result = build(project)
    expect(result.status, result.log).not.toBe(0)
    expect(result.log).toMatch(error)
    expect(fingerprint(output)).toBe(before)
    expect(existsSync(join(project, 'escaped.html'))).toBe(false)
  })

  it('空源集非零退出，保留旧输出', () => {
    const { project, output } = sandbox()
    rmSync(join(project, 'src'), { recursive: true })
    mkdirSync(join(project, 'src'))
    const before = fingerprint(output)
    const result = build(project)
    expect(result.status, result.log).not.toBe(0)
    expect(result.log).toMatch(/未找到书源文件/)
    expect(fingerprint(output)).toBe(before)
  })

  it.each([
    ['write', /生成阶段 beta\.ts/],
    ['backup', /输出切换失败/],
    ['switch', /输出切换失败/],
    ['corrupt', /候选产物校验失败/],
  ] as const)('%s 故障非零退出并保留原输出摘要', (fault, error) => {
    const { project, output } = sandbox()
    const before = fingerprint(output)
    const result = build(project, { fault })
    expect(result.status, result.log).not.toBe(0)
    expect(result.log).toMatch(error)
    expect(fingerprint(output)).toBe(before)
    expect(readdirSync(project).filter(name => name.startsWith('.dist-build-'))).toEqual([])
  })

  it('首次构建切换失败不留下部分输出', () => {
    const { project, output } = sandbox({ previous: false })
    const result = build(project, { fault: 'switch' })
    expect(result.status, result.log).not.toBe(0)
    expect(result.log).toMatch(/输出切换失败/)
    expect(existsSync(output)).toBe(false)
    expect(readdirSync(project).filter(name => name.startsWith('.dist-build-'))).toEqual([])
  })

  it('恢复也失败时保留旧产物备份并报告恢复位置', () => {
    const { project, output } = sandbox()
    const before = fingerprint(output)
    const result = build(project, { fault: 'rollback' })
    expect(result.status, result.log).not.toBe(0)
    expect(existsSync(output)).toBe(false)
    const retained = readdirSync(project).filter(name => name.startsWith('.dist-build-'))
    expect(retained).toHaveLength(1)
    const previous = join(project, retained[0], 'previous')
    expect(fingerprint(previous)).toBe(before)
    expect(result.log).toContain(`旧产物保留在 ${realpathSync(previous)}`)
  })

  it('成功切换后的清理失败报告警告，完整新产物仍可用', () => {
    const { project, output } = sandbox()
    const result = build(project, { fault: 'cleanup' })
    expect(result.status, result.log).toBe(0)
    expect(result.log).toMatch(/临时目录清理失败/)
    expect(existsSync(join(output, 'obsolete.txt'))).toBe(false)
    expect(JSON.parse(readFileSync(join(output, 'json', 'all.json'), 'utf8'))).toHaveLength(2)
  })

  it('正式 HTML 模板缺少内联入口时拒绝发布并保留旧输出', () => {
    const { project, output } = sandbox()
    writeFileSync(join(project, 'kit', 'templates', 'html.ejs'), '<!DOCTYPE html><html></html>')
    const before = fingerprint(output)
    const result = build(project)
    expect(result.status, result.log).not.toBe(0)
    expect(result.log).toMatch(/候选产物校验失败/)
    expect(fingerprint(output)).toBe(before)
  })

  it.each([
    ['空脚本', '<html><script></script></html>'],
    ['截断脚本', '<html><script><%- sourceCode.slice(0, 40) %></script></html>'],
    ['转义脚本', '<html><script><%= sourceCode %></script></html>'],
    ['注释中的脚本', '<html><!--<script><%- sourceCode %></script>--></html>'],
  ])('%s 不能替代本次编译入口，失败保留旧输出', (_, template) => {
    const { project, output } = sandbox()
    writeFileSync(join(project, 'kit', 'templates', 'html.ejs'), template)
    const before = fingerprint(output)
    const result = build(project)
    expect(result.status, result.log).not.toBe(0)
    expect(result.log).toMatch(/候选产物校验失败/)
    expect(fingerprint(output)).toBe(before)
  })

  it('同进程重建读取新源码、依赖和配置，并重新校验身份', () => {
    const { project } = sandbox()
    writeFileSync(join(project, 'labels.ts'), `
export const label = 'before'
`)
    writeFileSync(join(project, 'src', 'alpha.ts'), `
import { defineSource } from '@oevery/qysg-source-kit'
import { label } from '../labels'
export default defineSource({
  id: 'alpha', name: label, url: 'https://before.example/',
  operations: { async search() { return [{ name: label }] } },
})
`)
    writeFileSync(join(project, 'repeat.mts'), `
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { createContext, runInContext } from 'node:vm'
import { Window } from 'happy-dom'
import { buildSources } from './kit/src/node/build.ts'

await buildSources()
writeFileSync('labels.ts', "export const label = 'after'")
writeFileSync('src/alpha.ts', readFileSync('src/alpha.ts', 'utf8').replace('https://before.example/', 'https://after.example/'))
writeFileSync('qysg.config.ts', readFileSync('qysg.config.ts', 'utf8').replace("{ author }", "{ author, group: 'defaults-after' }"))
const result = await buildSources()
assert.equal(result.metas.find(meta => meta.id === 'alpha').name, 'after')
const json = readFileSync('dist/json/alpha.json', 'utf8')
const entry = JSON.parse(json)[0]
assert.equal(entry.bookSourceName, 'after')
assert.equal(entry.bookSourceUrl, 'https://after.example/')
assert.equal(entry.bookSourceGroup, 'defaults-after')
const html = readFileSync('dist/html/alpha.html', 'utf8')
const dom = new Window()
try {
  const scope = { document: dom.document, Node: dom.Node, URL, console, setTimeout, clearTimeout, addEventListener: dom.addEventListener.bind(dom), flutter_inappwebview: { callHandler: async () => null } }
  scope.window = scope
  runInContext(html.split('<script>')[1].split('</script>')[0], createContext(scope))
  assert.equal(JSON.parse(await scope.search('任意', 1))[0].name, 'after')
}
finally { await dom.happyDOM.close() }
writeFileSync('src/alpha.ts', readFileSync('src/alpha.ts', 'utf8').replace("id: 'alpha'", "id: 'wrong'"))
await assert.rejects(buildSources(), /身份校验 alpha.ts/)
assert.equal(readFileSync('dist/json/alpha.json', 'utf8'), json)
assert.equal(readFileSync('dist/html/alpha.html', 'utf8'), html)
`)
    const result = runNode(['--import', 'tsx', 'repeat.mts'], project, buildTimeout)
    expect(result.status, `${result.stdout}${result.stderr}`).toBe(0)
  })

  it.each(['same', 'parent', 'child'] as const)('拒绝覆盖链接源目录的实际 %s 路径并保留源与旧输出', (target) => {
    const { project, output } = sandbox()
    const shared = sharedInputs(project)
    renameSync(join(project, 'src'), join(shared, 'site-src'))
    symlinkSync(join(shared, 'site-src'), join(project, 'src'), 'dir')
    const actualSources = join(shared, 'site-src')
    const sourceBefore = fingerprint(actualSources)
    const outputBefore = fingerprint(output)
    const outdir = target === 'same'
      ? actualSources
      : target === 'parent'
        ? shared
        : join(actualSources, 'output')
    const result = build(project, {
      args: ['--outdir', outdir],
    })
    expect(result.status, result.log).not.toBe(0)
    expect(result.log).toMatch(/输出路径不能覆盖/)
    expect(fingerprint(actualSources)).toBe(sourceBefore)
    expect(fingerprint(output)).toBe(outputBefore)
  })

  it('单个源文件链接到输入目录外时仍保护实际源文件', () => {
    const { project, output } = sandbox()
    const shared = sharedInputs(project)
    mkdirSync(join(shared, 'src'), { recursive: true })
    renameSync(join(project, 'src', 'alpha.ts'), join(shared, 'src', 'alpha.ts'))
    symlinkSync(join(shared, 'src', 'alpha.ts'), join(project, 'src', 'alpha.ts'))
    const sourceBefore = fingerprint(shared)
    const outputBefore = fingerprint(output)
    const result = build(project, {
      args: ['--outdir', shared],
    })
    expect(result.status, result.log).not.toBe(0)
    expect(result.log).toMatch(/输出路径不能覆盖/)
    expect(fingerprint(shared)).toBe(sourceBefore)
    expect(fingerprint(output)).toBe(outputBefore)
  })

  it('拒绝覆盖链接种子的实际目录，保留种子、链接和旧产物', () => {
    const { project, output } = sandbox()
    const shared = projects.create()
    const seed = join(shared, 'recording.ts')
    const link = join(project, 'tests/seeds/alpha.ts')
    const content = `export default { getBook: { bookUrl: 'https://example.com/book' } }\n`
    writeFileSync(seed, content)
    mkdirSync(join(project, 'tests/seeds'), { recursive: true })
    symlinkSync(seed, link)
    const outputBefore = fingerprint(output)

    const result = build(project, {
      args: ['--outdir', shared],
    })

    expect(result.status, result.log).toBe(1)
    expect(result.log).toContain('输出路径不能覆盖')
    expect(readFileSync(seed, 'utf8')).toBe(content)
    expect(readlinkSync(link)).toBe(seed)
    expect(fingerprint(output)).toBe(outputBefore)
  })

  it.each(['same', 'parent', 'child'] as const)('拒绝覆盖链接核心目录的实际 %s 路径', (target) => {
    const { project, output } = sandbox()
    const shared = sharedInputs(project)
    const actualKit = join(shared, 'src', 'core')
    rmSync(join(project, 'kit', 'src', 'core'), { recursive: true })
    symlinkSync(actualKit, join(project, 'kit', 'src', 'core'), 'dir')
    const valid = build(project)
    expect(valid.status, valid.log).toBe(0)
    const inputBefore = fingerprint(shared)
    const outputBefore = fingerprint(output)
    const outdir = target === 'same'
      ? actualKit
      : target === 'parent'
        ? join(shared, 'src')
        : join(actualKit, 'output')
    const result = build(project, {
      args: ['--outdir', outdir],
    })
    expect(result.status, result.log).not.toBe(0)
    expect(result.log).toMatch(/输出路径不能覆盖/)
    expect(fingerprint(shared)).toBe(inputBefore)
    expect(fingerprint(output)).toBe(outputBefore)
  }, 2 * buildTimeout + 5000)

  it('拒绝覆盖单个链接的核心依赖所在目录', () => {
    const { project, output } = sandbox()
    const shared = sharedInputs(project)
    const actualHtml = join(shared, 'src', 'core', 'html.ts')
    rmSync(join(project, 'kit', 'src', 'core', 'html.ts'))
    symlinkSync(actualHtml, join(project, 'kit', 'src', 'core', 'html.ts'))
    const valid = build(project)
    expect(valid.status, valid.log).toBe(0)
    const inputBefore = fingerprint(shared)
    const outputBefore = fingerprint(output)
    const result = build(project, {
      args: [
        '--outdir',
        join(shared, 'src', 'core'),
      ],
    })
    expect(result.status, result.log).not.toBe(0)
    expect(result.log).toMatch(/输出路径不能覆盖/)
    expect(fingerprint(shared)).toBe(inputBefore)
    expect(fingerprint(output)).toBe(outputBefore)
  }, 2 * buildTimeout + 5000)

  function workspaceProject() {
    const workspace = projects.create()
    writeFileSync(join(workspace, 'pnpm-workspace.yaml'), 'packages: [sources, playground]')
    const sources = join(workspace, 'sources')
    mkdirSync(sources)
    copyTestProject(sources, ['qysg.config.ts', 'package.json'])
    mkdirSync(join(sources, 'src'))
    writeFileSync(join(sources, 'src/alpha.ts'), source('alpha'))
    return { workspace, sources }
  }

  it.each(['skills', '.github/workflows'])('构建拒绝覆盖工作区的 %s', (directory) => {
    const { workspace, sources } = workspaceProject()
    const outdir = join(workspace, directory)
    mkdirSync(outdir, { recursive: true })
    const original = join(outdir, 'original')
    writeFileSync(original, 'keep')
    const result = build(sources, {
      args: ['--outdir', outdir],
    })
    expect(result.status).not.toBe(0)
    expect(result.log).toContain('输出路径不能覆盖')
    expect(readFileSync(original, 'utf8')).toBe('keep')
  })

  it('工作区相邻项目仅允许输出到专用 dist', () => {
    const { workspace, sources } = workspaceProject()
    const playground = join(workspace, 'playground')
    mkdirSync(playground)
    writeFileSync(join(playground, 'package.json'), '{}')
    const rejected = build(sources, {
      args: ['--outdir', playground],
    })
    expect(rejected.log).toContain('输出路径不能覆盖')
    expect(readFileSync(join(playground, 'package.json'), 'utf8')).toBe('{}')
    const allowed = build(sources, {
      args: [
        '--outdir',
        join(playground, 'dist'),
      ],
    })
    expect(allowed.status, allowed.log).toBe(0)
  })

  it('页面样式缺少本地资源时保护旧产物', () => {
    const { project, output } = sandbox()
    const previous = fingerprint(output)
    writeFileSync(join(project, 'src/alpha.ts'), source('alpha', {
      pages: { detail: './detail.tsx' },
    }))
    writeFileSync(join(project, 'src/detail.tsx'), 'import \'./detail.css\'\nexport default function Detail() { return <p>书籍</p> }')
    writeFileSync(join(project, 'src/detail.css'), 'p { background:url(./missing.png) }')
    const result = build(project)
    expect(result.status).toBe(1)
    expect(fingerprint(output)).toBe(previous)
  })

  it('拒绝将项目 Codex 配置目录替换为产物，保留配置与旧输出', () => {
    const { project, output } = sandbox()
    const configDir = join(project, '.codex')
    const config = '[mcp_servers.example]\ncommand = "node"\n'
    mkdirSync(configDir)
    writeFileSync(join(configDir, 'config.toml'), config)
    const configBefore = fingerprint(configDir)
    const outputBefore = fingerprint(output)
    const result = build(project, {
      args: ['--outdir', '.codex'],
    })
    expect(result.status, result.log).not.toBe(0)
    expect(result.log).toMatch(/输出路径不能覆盖/)
    expect(readFileSync(join(configDir, 'config.toml'), 'utf8')).toBe(config)
    expect(fingerprint(configDir)).toBe(configBefore)
    expect(fingerprint(output)).toBe(outputBefore)
  })

  it('显式输出拒绝符号链接目录，原目标保持不变', () => {
    const { project, output } = sandbox()
    symlinkSync(output, join(project, 'linked'), 'dir')
    const before = fingerprint(output)
    const result = build(project, {
      args: ['--outdir', 'linked'],
    })
    expect(result.status, result.log).not.toBe(0)
    expect(result.log).toMatch(/输出路径必须为普通目录/)
    expect(fingerprint(output)).toBe(before)
  })

  it.each(['.', 'src', 'tests', 'linked/src'])('--outdir=%s 不覆盖项目输入，包括符号链接父目录', (outdir) => {
    const { project } = sandbox()
    symlinkSync(project, join(project, 'linked'), 'dir')
    const sourcesBefore = fingerprint(join(project, 'src'))
    const result = build(project, {
      args: ['--outdir', outdir],
    })
    expect(result.status, result.log).not.toBe(0)
    expect(result.log).toMatch(/输出路径不能覆盖/)
    expect(fingerprint(join(project, 'src'))).toBe(sourcesBefore)
  })
})

it('预览隔离无效书源，严格发现仍报告缺少的页面入口', async () => {
  const root = projects.create()
  copyTestProject(root, ['qysg.config.ts', 'package.json'])
  const src = join(root, 'src')
  mkdirSync(src)
  writeFileSync(join(src, 'alpha.ts'), source('alpha', {
    pages: { book: './book.tsx' },
  }))
  writeFileSync(join(src, 'book.tsx'), 'export default function Book() { return null }')
  writeFileSync(join(src, 'beta.ts'), source('beta', {
    pages: { bad: './missing.tsx' },
  }))
  writeFileSync(join(src, 'gamma.ts'), 'export default {')
  const report = vi.fn()
  const previews = await previewSources(root, report)
  expect(previews.map(item => item.id)).toEqual(['alpha'])
  expect(report.mock.calls.map(([id]) => id)).toEqual(['beta', 'gamma'])
  await expect(previewSources(root)).rejects.toThrow('page.entry.not-found')
  mkdirSync(join(src, 'gamma'))
  writeFileSync(join(src, 'gamma/index.ts'), source('gamma'))
  report.mockClear()
  expect((await previewSources(root, report)).map(item => item.id)).toEqual(['alpha'])
  expect(report).toHaveBeenCalledWith('gamma', expect.objectContaining({
    message: expect.stringContaining('source.entry.conflict'),
  }))
  await expect(previewSources(root)).rejects.toThrow('source.entry.conflict')
})
