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

function bundle(id, url) {
  const data = JSON.parse(readFileSync(join(build, 'json', `${id}.json`), 'utf8'))
  const source = readFileSync(join(build, 'html', `${id}.html`), 'utf8')
  const scripts = source.match(/<script>[\s\S]*?<\/script>/gi)
  if (data.length !== 1 || data[0].bookSourceUrl !== url || scripts?.length !== 1)
    throw new Error(`${id} 探测包入口不匹配`)
  const [script] = scripts
  data[0].html = `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><title>${data[0].bookSourceName}</title><body>${script}</body></html>`
  return {
    script,
    json: JSON.stringify(data),
  }
}

try {
  execFileSync('qysg', [
    '--project',
    project,
    'build',
    '--outdir',
    build,
  ], { stdio: 'inherit' })
  const ui = bundle('uiprobe', 'https://ui-v5.invalid')
  const app = bundle('appprobe3', 'https://appprobe3.invalid')
  const mix = bundle('appprobemix', 'https://appprobemix.invalid')
  const preview = renderWorkbench(readFileSync(join(project, 'preview.html'), 'utf8'))
  mkdirSync(out, { recursive: true })
  writeFileSync(join(out, 'qysg-ui-v5.json'), ui.json)
  writeFileSync(join(out, 'appprobe3.json'), app.json)
  writeFileSync(join(out, 'appprobemix.json'), mix.json)
  writeFileSync(join(out, 'preview.html'), preview.replace('<!-- source -->', () => ui.script))
  process.stdout.write(`${out}\n`)
}
finally {
  rmSync(work, { recursive: true, force: true })
}
