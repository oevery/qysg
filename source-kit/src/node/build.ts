import type { ScopedImport } from 'tsx/esm/api'
import type { ProjectConfig, ResolvedMeta } from '../types/config.ts'
import type { SourceMeta } from '../types/index.ts'
import { deepStrictEqual } from 'node:assert'
import { randomUUID } from 'node:crypto'
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { defu } from 'defu'
import ejs from 'ejs'
import * as esbuild from 'esbuild'
import { register } from 'tsx/esm/api'
import { KIT_ROOT, ROOT, SOURCES_DIR, TEMPLATES_DIR } from './paths.ts'

const ID_PATTERN = /^[a-z\d]+$/i

async function importMeta(sourceFile: string, load: ScopedImport, defaults: ResolvedMeta): Promise<ResolvedMeta> {
  const config: SourceMeta = (await load(pathToFileURL(sourceFile).href, import.meta.url)).default
  if (!config || typeof config !== 'object')
    throw new Error('缺少书源默认导出')
  for (const key of ['id', 'name', 'url'] as const) {
    if (typeof config[key] !== 'string' || !config[key].trim())
      throw new Error(`元数据 ${key} 必须为非空字符串`)
  }
  if (!ID_PATTERN.test(config.id) || config.id.toLowerCase() === 'all')
    throw new Error('元数据 id 只能包含字母和数字，且不能为保留名 all')
  for (const key of ['group', 'author'] as const) {
    if (config[key] !== undefined && typeof config[key] !== 'string')
      throw new Error(`元数据 ${key} 必须为字符串`)
  }
  for (const key of ['jquery', 'cookieJar', 'enabled', 'enabledFind', 'enabledHelp', 'enabledLogin'] as const) {
    if (config[key] !== undefined && typeof config[key] !== 'boolean')
      throw new Error(`元数据 ${key} 必须为布尔值`)
  }
  if (config.scripts !== undefined && (!Array.isArray(config.scripts) || config.scripts.some(value => typeof value !== 'string')))
    throw new Error('元数据 scripts 必须为字符串数组')

  return defu({
    name: config.name,
    id: config.id,
    url: config.url,
    jquery: config.jquery,
    cookieJar: config.cookieJar,
    group: config.group,
    scripts: config.scripts,
    enabled: config.enabled,
    enabledFind: config.enabledFind,
    enabledHelp: config.enabledHelp,
    enabledLogin: config.enabledLogin,
    author: config.author,
  }, defaults)
}

function indexEntry(meta: ResolvedMeta, baseUrl: string) {
  return {
    bookSourceUrl: meta.url,
    bookSourceName: meta.name,
    bookSourceGroup: meta.group,
    enabled: meta.enabled,
    enabledExplore: meta.enabledFind,
    help: meta.enabledHelp,
    login: meta.enabledLogin,
    author: meta.author,
    html: `${baseUrl.replace(/\/+$/, '')}/html/${meta.id}.html`,
  }
}

async function buildSource(sourceFile: string, meta: ResolvedMeta, htmlTemplate: string, candidate: string, config: ProjectConfig, buildTime: string) {
  const installer = fileURLToPath(new URL(import.meta.url.endsWith('.ts') ? '../app/install.ts' : '../app/install.js', import.meta.url))
  const defaults = { author: meta.author, homepage: config.HOMEPAGE, userAgent: config.DEFAULT_UA }
  const result = await esbuild.build({
    stdin: {
      contents: `import source from ${JSON.stringify(sourceFile)}; import { installApp } from ${JSON.stringify(installer)}; installApp(source, ${meta.cookieJar}, ${JSON.stringify(defaults)});`,
      resolveDir: ROOT,
      sourcefile: 'app-entry.ts',
      loader: 'ts',
    },
    bundle: true,
    format: 'iife',
    platform: 'browser',
    write: false,
    target: 'es2017',
    charset: 'utf8',
    minifyWhitespace: true,
    minifyIdentifiers: true,
    minifySyntax: false,
    metafile: true,
  })
  const sourceCode = result.outputFiles[0].text
  const html = ejs.render(htmlTemplate, { meta, sourceCode, buildTime, baseUrl: config.BASE_URL.replace(/\/+$/, '') }, { filename: join(TEMPLATES_DIR, 'html.ejs') })
  writeFileSync(join(candidate, 'html', `${meta.id}.html`), html)
  writeFileSync(join(candidate, 'json', `${meta.id}.json`), `${JSON.stringify([indexEntry(meta, config.BASE_URL)], null, 2)}\n`)
  return {
    code: sourceCode,
    inputs: Object.keys(result.metafile.inputs).filter(input => input !== 'app-entry.ts').map(input => resolve(input)),
  }
}

function validateArtifacts(candidate: string, metas: ResolvedMeta[], bundles: string[], baseUrl: string) {
  deepStrictEqual(readdirSync(candidate).sort(), ['html', 'index.html', 'json'])
  const homepage = readFileSync(join(candidate, 'index.html'), 'utf8')
  if (!homepage.includes('</html>') || metas.some(meta => !homepage.includes(`html/${meta.id}.html`)))
    throw new Error('首页未包含完整书源列表')
  deepStrictEqual(readdirSync(join(candidate, 'html')).sort(), metas.map(meta => `${meta.id}.html`).sort())
  deepStrictEqual(readdirSync(join(candidate, 'json')).sort(), [...metas.map(meta => `${meta.id}.json`), 'all.json'].sort())
  const all = JSON.parse(readFileSync(join(candidate, 'json', 'all.json'), 'utf8'))
  deepStrictEqual(all, metas.map(meta => indexEntry(meta, baseUrl)))
  for (const [i, meta] of metas.entries()) {
    deepStrictEqual(JSON.parse(readFileSync(join(candidate, 'json', `${meta.id}.json`), 'utf8')), [indexEntry(meta, baseUrl)])
    const html = readFileSync(join(candidate, 'html', `${meta.id}.html`), 'utf8')
    // 按当前 HTML 模板的无属性内联入口核对；注释中的标签不能充当入口。
    const scripts = [...html.matchAll(/<!--[\s\S]*?-->|<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)]
      .filter(match => match[1]?.trim() === '')
      .map(match => match[2].trim())
    if (!html.includes('</html>') || scripts.filter(script => script === bundles[i].trim()).length !== 1)
      throw new Error(`${meta.id}.html 未完整嵌入本次编译的内联入口`)
  }
}

function contains(parent: string, child: string) {
  const path = relative(parent, child)
  return path === '' || (path !== '..' && !path.startsWith(`..${sep}`) && !isAbsolute(path))
}

function resolvePhysical(path: string) {
  const absolute = resolve(path)
  if (existsSync(absolute))
    return realpathSync(absolute)
  let parent = dirname(absolute)
  while (!existsSync(parent))
    parent = dirname(parent)
  return resolve(realpathSync(parent), relative(parent, absolute))
}

function resolveOutput(path: string) {
  const stat = lstatSync(resolve(path), { throwIfNoEntry: false })
  if (stat && (!stat.isDirectory() || stat.isSymbolicLink()))
    throw new Error('输出路径必须为普通目录')
  return resolvePhysical(path)
}

function protectInputs(outdir: string, inputs: string[]) {
  if (contains(outdir, ROOT) || inputs.map(resolvePhysical).some(input => contains(input, outdir) || contains(outdir, input)))
    throw new Error('输出路径不能覆盖项目根目录或构建输入')
}

/** 完整构建后替换输出。调用者负责同一目标串行执行；不执行源操作或退出进程。 */
export async function buildSources(options: { outdir?: string } = {}) {
  const outdir = resolveOutput(options.outdir ?? join(ROOT, 'dist'))
  const entries = readdirSync(SOURCES_DIR).filter(file => file.endsWith('.ts')).sort()
  const parent = dirname(ROOT)
  const workspaceRoot = existsSync(join(parent, 'pnpm-workspace.yaml')) ? parent : ROOT
  const inputs = [
    ...['src', 'scripts', 'tests', 'docs', 'node_modules', '.agents', '.codex', '.rsp', '.git', 'qysg.config.ts', 'package.json', 'pnpm-lock.yaml', 'tsconfig.json'].map(path => join(ROOT, path)),
    ...['src/source-kit', 'src/app', 'src/types', 'src/node'].map(path => join(KIT_ROOT, path)),
    KIT_ROOT,
    ...['.git', '.rsp', '.agents', '.codex', 'docs', 'node_modules', 'package.json', 'pnpm-workspace.yaml', 'pnpm-lock.yaml'].map(path => join(workspaceRoot, path)),
    SOURCES_DIR,
    TEMPLATES_DIR,
    ...entries.map(file => join(SOURCES_DIR, file)),
  ]
  // --outdir 原先只追加文件；整目录替换后必须保护项目输入。
  protectInputs(outdir, inputs)
  if (!entries.length)
    throw new Error('发现阶段：未找到书源文件 (src/*.ts)')

  const metas: ResolvedMeta[] = []
  const identities = new Set<string>()
  // 每次调用独立装载配置、源及其依赖，不能复用 Node 的旧模块图。
  const scope = register({ namespace: randomUUID() })
  let config: ProjectConfig
  try {
    config = await scope.import(pathToFileURL(join(ROOT, 'qysg.config.ts')).href, import.meta.url)
    for (const file of entries) {
      try {
        const meta = await importMeta(join(SOURCES_DIR, file), scope.import, config.META_DEFAULTS)
        const identity = meta.id.toLowerCase()
        if (identities.has(identity))
          throw new Error(`重复源 id：${meta.id}`)
        identities.add(identity)
        metas.push(meta)
      }
      catch (cause) {
        throw new Error(`元数据阶段 ${file} 失败`, { cause })
      }
    }
  }
  finally {
    await scope.unregister()
  }
  for (let i = 0; i < entries.length; i++) {
    if (entries[i] !== `${metas[i].id}.ts`)
      throw new Error(`身份校验 ${entries[i]} 失败：id 必须与文件名一致`)
  }

  const htmlTemplate = readFileSync(join(TEMPLATES_DIR, 'html.ejs'), 'utf8')
  const indexTemplate = readFileSync(join(TEMPLATES_DIR, 'index.ejs'), 'utf8')
  const buildTime = `${new Date().toLocaleString('zh-CN', { timeZone: config.TIMEZONE })} (${config.TIMEZONE})`
  mkdirSync(dirname(outdir), { recursive: true })
  const workspace = mkdtempSync(join(dirname(outdir), `.${basename(outdir)}-build-`))
  const candidate = join(workspace, 'candidate')
  const previous = join(workspace, 'previous')
  let keepPrevious = false
  const warnings: string[] = []
  try {
    mkdirSync(join(candidate, 'html'), { recursive: true })
    mkdirSync(join(candidate, 'json'))
    const results = await Promise.allSettled(entries.map(async (file, i) => {
      try {
        return await buildSource(join(SOURCES_DIR, file), metas[i], htmlTemplate, candidate, config, buildTime)
      }
      catch (cause) {
        throw new Error(`生成阶段 ${file} 失败`, { cause })
      }
    }))
    const errors = results.filter(result => result.status === 'rejected').map(result => result.reason)
    if (errors.length)
      throw new AggregateError(errors, '构建失败，不替换旧产物')
    const compiled = results.filter(result => result.status === 'fulfilled').map(result => result.value)
    // 编译图包含目录内单文件链接和外部依赖，切换前再次保护其真实路径。
    protectInputs(outdir, compiled.flatMap(result => result.inputs))
    const bundles = compiled.map(result => result.code)
    writeFileSync(join(candidate, 'json', 'all.json'), `${JSON.stringify(metas.map(meta => indexEntry(meta, config.BASE_URL)), null, 2)}\n`)
    writeFileSync(join(candidate, 'index.html'), ejs.render(indexTemplate, {
      metas,
      buildTime,
      homepage: config.HOMEPAGE,
      baseUrl: config.BASE_URL.replace(/\/+$/, ''),
    }, { filename: join(TEMPLATES_DIR, 'index.ejs') }))
    try {
      validateArtifacts(candidate, metas, bundles, config.BASE_URL)
    }
    catch (cause) {
      throw new Error('候选产物校验失败，不替换旧产物', { cause })
    }

    let movedPrevious = false
    try {
      if (existsSync(outdir)) {
        renameSync(outdir, previous)
        movedPrevious = true
      }
      renameSync(candidate, outdir)
    }
    catch (cause) {
      if (movedPrevious) {
        try {
          renameSync(previous, outdir)
        }
        catch (rollbackError) {
          keepPrevious = true
          throw new AggregateError([cause, rollbackError], `切换和恢复失败，旧产物保留在 ${previous}`)
        }
      }
      throw new Error('输出切换失败，旧产物未变或已恢复', { cause })
    }
  }
  finally {
    if (!keepPrevious) {
      try {
        rmSync(workspace, { recursive: true, force: true })
      }
      catch {
        // 已发布后的清理失败不能把成功构建报告为失败。
        warnings.push(`临时目录清理失败，请检查 ${workspace}`)
      }
    }
  }
  return { outdir, metas, warnings }
}
