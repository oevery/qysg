import { Buffer } from 'node:buffer'
import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { defineConfig } from 'vite'
import { cards } from './src/appprobemix/cards.ts'
import { renderWorkbench } from './template.mjs'
import 'tsx/esm'

const { previewSources, qysg } = await import('@oevery/qysg-source-kit/vite')
const roots = new Map([
  ['playground', import.meta.dirname],
  [
    'sources',
    join(import.meta.dirname, '../sources'),
  ],
])

function scenarios() {
  const scenes = new Map<string, { root: string, file: string }>()
  for (const [project, root] of roots) {
    const fixtures = join(root, 'tests/fixtures')
    for (const item of readdirSync(fixtures, { withFileTypes: true })) {
      if (!item.isDirectory() || !/^[a-z0-9]+$/i.test(item.name) || item.name === 'imports')
        continue
      const directory = join(fixtures, item.name)
      for (const file of readdirSync(directory)) {
        if (file.endsWith('.scenario.json')) {
          scenes.set(`${project}/${item.name}/${file}`, {
            root,
            file: join(directory, file),
          })
        }
      }
    }
  }
  return scenes
}

async function catalog(project: string, root: string) {
  const errors: { project: string, id: string, name: string, error: string }[] = []
  function report(id: string, error: unknown) {
    errors.push({
      project,
      id,
      name: `${id} · 加载失败`,
      error: String(error),
    })
  }
  try {
    const sources = await previewSources(root, report)
    const items = sources.map(({ id, name, pages }) => ({ project, id, name, pages }))
    return [
      ...items,
      ...errors,
    ]
  }
  catch (error) {
    report(project, error)
    return errors
  }
}

const devEntries = new Map<string, string>()

export default defineConfig({
  plugins: [
    qysg({
      devEntry: id => devEntries.get(id),
    }),
    {
      name: 'qysg:offline',
      transformIndexHtml: renderWorkbench,
      configureServer(server) {
        server.middlewares.use('/mix', (req, res) => {
          const match = req.url?.match(/^\/D\/[12]\/([123])\.png$/)
          if (!match)
            return res.writeHead(404).end()
          if (req.headers.referer !== 'https://appprobemix.invalid/')
            return res.writeHead(403).end()
          res.writeHead(200, { 'Content-Type': 'image/png', 'Cache-Control': 'no-store' })
          res.end(Buffer.from(cards[Number(match[1]) - 1], 'base64'))
        })
        server.middlewares.use('/preview', async (req, res) => {
          res.setHeader('Cache-Control', 'no-store')
          try {
            const params = new URL(req.url!, 'http://localhost').searchParams
            const id = params.get('id')
            if (!id) {
              res.setHeader('Content-Type', 'application/json')
              const projects = await Promise.all(Array.from(roots, ([project, root]) => catalog(project, root)))
              return res.end(JSON.stringify(projects.flat()))
            }
            const project = params.get('project') ?? (id === 'uiprobe' || id === 'appprobe3'
              ? 'playground'
              : 'sources')
            const root = roots.get(project)
            if (!root)
              throw new Error('未找到项目')
            const sources = await previewSources(root, (failed, error) => {
              if (failed === id)
                throw error
            })
            const source = sources.find(item => item.id === id)
            if (!source)
              throw new Error('未找到书源')
            const { code, renderPage } = await source.compile()
            const template = renderWorkbench(readFileSync(join(import.meta.dirname, 'preview.html'), 'utf8'))
            const entry = source.devEntry()
            const entryId = project + id
            devEntries.set(entryId, entry)
            const preview = {
              revision: createHash('sha256').update(entry).digest('hex').slice(0, 12),
              id,
              project,
              entryId,
              pages: source.pages,
              document: renderPage(source.pages[0], { title: source.name }),
            }
            const data = JSON.stringify(preview).replaceAll('<', '\\u003c')
            res.setHeader('Content-Type', 'text/html;charset=utf-8')
            res.end(template.replace('<!-- source -->', () =>
              `<script>window.preview = ${data}</script><script src="/offline.js"></script><script>${code}</script>`))
          }
          catch (error) {
            server.config.logger.error(String(error))
            res.statusCode = 500
            res.setHeader('Content-Type', 'text/plain;charset=utf-8')
            res.end('加载书源失败，请查看开发服务日志')
          }
        })
        server.middlewares.use('/scenarios', async (req, res) => {
          const scene = new URL(req.url!, 'http://localhost').searchParams.get('scene')
          res.setHeader('Content-Type', 'application/json')
          const scenes = scenarios()
          if (!scene) {
            return res.end(JSON.stringify([
              ...scenes.keys(),
            ]))
          }
          const target = scenes.get(scene)
          if (!target || req.method !== 'POST') {
            res.statusCode = 400
            return res.end('{}')
          }
          try {
            const { stdout } = await promisify(execFile)('qysg', [
              'source',
              'replay',
              target.file,
            ], { cwd: target.root })
            res.end(stdout)
          }
          catch (error) {
            res.statusCode = 422
            res.end((error as { stdout?: string }).stdout || '{"status":"failed"}')
          }
        })
      },
    },
  ],
})
