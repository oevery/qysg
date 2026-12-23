import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import process from 'node:process'
import { renderWorkbench } from './template.mjs'

const project = import.meta.dirname
const work = mkdtempSync(join(tmpdir(), 'qysg-playground-'))
const build = join(work, 'build')
const out = join(project, 'dist')
try {
  execFileSync('qysg', [
    '--project',
    project,
    'build',
    '--outdir',
    build,
  ], { stdio: 'inherit' })
  const data = JSON.parse(readFileSync(join(build, 'json/uiprobe.json'), 'utf8'))
  const source = readFileSync(join(build, 'html/uiprobe.html'), 'utf8')
  const scripts = source.match(/<script>[\s\S]*?<\/script>/gi)
  if (data.length !== 1 || scripts?.length !== 1)
    throw new Error('探测包缺少唯一入口')
  const [script] = scripts
  data[0].html = `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><title>轻悦 UI 探测 V5</title><body>${script}</body></html>`
  const preview = renderWorkbench(readFileSync(join(project, 'preview.html'), 'utf8'))
  mkdirSync(out, { recursive: true })
  writeFileSync(join(out, 'qysg-ui-v5.json'), JSON.stringify(data))
  writeFileSync(join(out, 'preview.html'), preview.replace('<!-- source -->', () => script))
  process.stdout.write(`${out}\n`)
}
finally {
  rmSync(work, { recursive: true, force: true })
}
