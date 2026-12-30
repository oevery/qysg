import type { ResolvedMeta } from '../types/config.ts'
import type { SourceDefinition } from '../types/index.ts'
import type { ResolvedConfig } from './config.ts'
import { deepStrictEqual } from 'node:assert'
import { Buffer } from 'node:buffer'
import { randomUUID } from 'node:crypto'
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'
import ejs from 'ejs'
import { register } from 'tsx/esm/api'
import { compileImportPage, compileSource } from '../vite/compile.ts'
import { loadProjectConfig } from './config.ts'
import { checkSeeds, contains, importMeta, resolvePhysical } from './inputs.ts'
import { KIT_ROOT, ROOT, SEEDS_DIR, SOURCES_DIR, TEMPLATES_DIR } from './paths.ts'
import { sourceEntries } from './source-entries.ts'

export class SourceBuildError extends Error {
  constructor(readonly file: string, readonly phase: 'metadata' | 'identity' | 'generate', message: string, cause?: unknown) {
    super(message, { cause })
  }
}

function sourcePath(id: string, cleanUrls: boolean) {
  return cleanUrls
    ? `html/${id}`
    : `html/${id}.html`
}

function indexEntry(meta: ResolvedMeta, { baseUrl, cleanUrls }: ResolvedConfig) {
  return {
    bookSourceUrl: meta.url,
    bookSourceName: meta.name,
    bookSourceGroup: meta.group,
    enabled: meta.enabled,
    enabledExplore: meta.enabledFind,
    help: meta.enabledHelp,
    login: meta.enabledLogin,
    author: meta.author,
    html: `${baseUrl}/${sourcePath(meta.id, cleanUrls)}`,
  }
}

async function buildSource(sourceFile: string, meta: ResolvedMeta & Pick<SourceDefinition, 'pages'>, htmlTemplate: string, candidate: string, config: ResolvedConfig, page: { buildTime: string, pageCss: string, pageScript: string }, seedFiles: ReadonlySet<string>) {
  const { code: sourceCode, inputs, renderPage, sizes } = await compileSource(ROOT, sourceFile, meta, {
    author: meta.author,
    homepage: config.homepage,
    userAgent: config.defaultUserAgent,
  })
  checkSeeds(inputs, SEEDS_DIR, seedFiles)
  const html = ejs.render(htmlTemplate, {
    ...page,
    meta,
    sourceCode,
    cleanUrls: config.cleanUrls,
    baseUrl: config.baseUrl,
  }, {
    filename: join(TEMPLATES_DIR, 'html.ejs'),
    rmWhitespace: true,
  })
  writeFileSync(join(candidate, 'html', `${meta.id}.html`), html)
  const entry = indexEntry(meta, config)
  writeFileSync(join(candidate, 'json', `${meta.id}.json`), `${JSON.stringify([entry])}\n`)
  return {
    code: sourceCode,
    inputs,
    renderPage,
    sizes: {
      htmlBytes: Buffer.byteLength(html),
      ...sizes,
    },
  }
}

function validateArtifacts(candidate: string, metas: ResolvedMeta[], bundles: string[], config: ResolvedConfig) {
  deepStrictEqual(readdirSync(candidate).sort(), ['html', 'index.html', 'json'])
  const homepage = readFileSync(join(candidate, 'index.html'), 'utf8')
  if (!homepage.includes('</html>') || metas.some(meta => !homepage.includes(`href="${sourcePath(meta.id, config.cleanUrls)}"`)))
    throw new Error('首页未包含完整书源列表')
  deepStrictEqual(readdirSync(join(candidate, 'html')).sort(), metas.map(meta => `${meta.id}.html`).sort())
  deepStrictEqual(readdirSync(join(candidate, 'json')).sort(), [
    ...metas.map(meta => `${meta.id}.json`),
    'all.json',
  ].sort())
  const all = JSON.parse(readFileSync(join(candidate, 'json', 'all.json'), 'utf8'))
  deepStrictEqual(all, metas.map(meta => indexEntry(meta, config)))
  for (const [i, meta] of metas.entries()) {
    deepStrictEqual(JSON.parse(readFileSync(join(candidate, 'json', `${meta.id}.json`), 'utf8')), [
      indexEntry(meta, config),
    ])
    const html = readFileSync(join(candidate, 'html', `${meta.id}.html`), 'utf8')
    // 按当前 HTML 模板的无属性内联入口核对；注释中的标签不能充当入口。
    const scripts = [
      ...html.matchAll(/<!--[\s\S]*?-->|<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi),
    ]
      .filter(match => match[1]?.trim() === '')
      .map(match => match[2].trim())
    if (!html.includes('</html>') || scripts.filter(script => script === bundles[i].trim()).length !== 1)
      throw new Error(`${meta.id}.html 未完整嵌入本次编译的内联入口`)
  }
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
  const entries = sourceEntries(SOURCES_DIR)
  const parent = dirname(ROOT)
  const workspaceRoot = existsSync(join(parent, 'pnpm-workspace.yaml'))
    ? parent
    : ROOT
  const inputs = [
    ...[
      'src',
      'pages',
      'scripts',
      'tests',
      'docs',
      'node_modules',
      '.agents',
      '.codex',
      '.rsp',
      '.git',
      'qysg.config.ts',
      'package.json',
      'pnpm-lock.yaml',
      'tsconfig.json',
    ].map(path => join(ROOT, path)),
    KIT_ROOT,
    // 包根路径无法覆盖链接到包外的模块目录，源码和已安装的包均按实际结构发现。
    ...['src', 'dist'].flatMap((folder) => {
      const directory = join(KIT_ROOT, folder)
      if (!existsSync(directory))
        return []
      return [
        directory,
        ...readdirSync(directory).map(name => join(directory, name)),
      ]
    }),
    // 工作区下的其他项目仅允许写入各自的 dist。
    ...readdirSync(workspaceRoot, { withFileTypes: true })
      .filter(item => item.isDirectory() && !item.name.startsWith('.') && item.name !== 'node_modules')
      .map(item => join(workspaceRoot, item.name))
      .filter(path => path !== ROOT && existsSync(join(path, 'package.json')) && !contains(join(path, 'dist'), outdir)),
    ...[
      '.git',
      '.github',
      '.rsp',
      '.agents',
      '.codex',
      'docs',
      'skills',
      'node_modules',
      'package.json',
      'pnpm-workspace.yaml',
      'pnpm-lock.yaml',
    ].map(path => join(workspaceRoot, path)),
    SOURCES_DIR,
    TEMPLATES_DIR,
    ...entries.map(({ file }) => join(SOURCES_DIR, file)),
  ]
  // --outdir 原先只追加文件；整目录替换后必须保护项目输入。
  protectInputs(outdir, inputs)
  if (!entries.length)
    throw new Error('发现阶段：未找到书源文件 (src/*.ts 或 src/*/index.ts)')

  const metas: ResolvedMeta[] = []
  const identities = new Set<string>()
  // 每次调用独立装载配置、源及其依赖，不能复用 Node 的旧模块图。
  const scope = register({
    namespace: randomUUID(),
  })
  let config: ResolvedConfig
  try {
    config = await loadProjectConfig(scope.import)
    for (const { file } of entries) {
      try {
        const meta = await importMeta(join(SOURCES_DIR, file), scope.import, config.sourceDefaults)
        const identity = meta.id.toLowerCase()
        if (identities.has(identity))
          throw new Error(`重复源 id：${meta.id}`)
        identities.add(identity)
        metas.push(meta)
      }
      catch (cause) {
        throw new SourceBuildError(`src/${file}`, 'metadata', `元数据阶段 ${file} 失败`, cause)
      }
    }
  }
  finally {
    await scope.unregister()
  }
  for (let i = 0; i < entries.length; i++) {
    const { file, id } = entries[i]
    if (id !== metas[i].id)
      throw new SourceBuildError(`src/${file}`, 'identity', `身份校验 ${file} 失败：id 必须与入口的文件名或目录名一致`)
  }

  const htmlTemplate = readFileSync(join(TEMPLATES_DIR, 'html.ejs'), 'utf8')
  const indexTemplate = readFileSync(join(TEMPLATES_DIR, 'index.ejs'), 'utf8')
  const { pageCss, pageScript, inputs: pageInputs } = await compileImportPage(TEMPLATES_DIR)
  const page = {
    buildTime: `${new Date().toLocaleString('zh-CN', { timeZone: config.timezone })} (${config.timezone})`,
    pageCss,
    pageScript,
  }
  // 编译器记录符号链接的目标，种子入口可能指向目录外。
  const seedFiles = new Set(entries.map(({ id }) => resolvePhysical(join(SEEDS_DIR, `${id}.ts`))))
  checkSeeds(pageInputs, SEEDS_DIR, seedFiles)
  mkdirSync(dirname(outdir), { recursive: true })
  const workspace = mkdtempSync(join(dirname(outdir), `.${basename(outdir)}-build-`))
  const candidate = join(workspace, 'candidate')
  const previous = join(workspace, 'previous')
  let keepPrevious = false
  const warnings: string[] = []
  const artifacts = new Map<string, Pick<Awaited<ReturnType<typeof buildSource>>, 'renderPage' | 'sizes'>>()
  try {
    mkdirSync(join(candidate, 'html'), { recursive: true })
    mkdirSync(join(candidate, 'json'))
    const results = await Promise.allSettled(entries.map(async ({ file }, i) => {
      try {
        return await buildSource(join(SOURCES_DIR, file), metas[i], htmlTemplate, candidate, config, page, seedFiles)
      }
      catch (cause) {
        throw new SourceBuildError(`src/${file}`, 'generate', `生成阶段 ${file} 失败`, cause)
      }
    }))
    const errors = results.filter(result => result.status === 'rejected').map(result => result.reason)
    if (errors.length)
      throw new AggregateError(errors, '构建失败，不替换旧产物')
    const compiled = results.filter(result => result.status === 'fulfilled').map(result => result.value)
    // 切换前保护编译输入和录制种子的真实路径。
    protectInputs(outdir, [
      ...seedFiles,
      ...pageInputs,
      ...compiled.flatMap(result => result.inputs),
    ])
    compiled.forEach(({ renderPage, sizes }, index) => artifacts.set(metas[index].id, { renderPage, sizes }))
    const bundles = compiled.map(result => result.code)
    writeFileSync(join(candidate, 'json', 'all.json'), `${JSON.stringify(metas.map(meta => indexEntry(meta, config)))}\n`)
    writeFileSync(join(candidate, 'index.html'), ejs.render(indexTemplate, {
      ...page,
      metas,
      sourcePath,
      cleanUrls: config.cleanUrls,
      homepage: config.homepage,
      baseUrl: config.baseUrl,
    }, {
      filename: join(TEMPLATES_DIR, 'index.ejs'),
      rmWhitespace: true,
    }))
    try {
      validateArtifacts(candidate, metas, bundles, config)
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
  return { outdir, metas, warnings, artifacts }
}
