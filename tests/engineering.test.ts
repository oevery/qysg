// @vitest-environment node

import { globSync, writeFileSync } from 'node:fs'
import { dirname, matchesGlob, relative, resolve } from 'node:path'
import { ESLint } from 'eslint'
import ts from 'typescript'
import { expect, it } from 'vitest'
import { temporaryDirectories } from '../source-kit/tests/node/project'

const eslint = new ESLint()

async function rules(filePath: string, code: string) {
  const [result] = await eslint.lintText(code, { filePath })
  expect(result.messages.filter(message => !message.ruleId)).toEqual([])
  return result.messages.map(message => message.ruleId).filter(id =>
    id === 'qysg/boundary' || id?.startsWith('no-restricted-') || id?.startsWith('react-hooks/'))
}

it('静态导入、转导出和动态引用遵循模块边界', async () => {
  for (const [file, dependency] of [
    ['source-kit/src/core/a.ts', '../presentation/settings'],
    ['source-kit/src/presentation/a.ts', '../app/page'],
    ['source-kit/src/app/a.ts', '../vite/compile'],
    ['source-kit/src/ui/a.tsx', '../app/bridge'],
    ['source-kit/src/vite/a.ts', '../../../sources/src/demo'],
    ['sources/src/demo.ts', 'fs'],
    ['sources/src/demo/index.ts', './pages/comments.tsx'],
    ['sources/src/demo/index.ts', '@oevery/qysg-source-kit/ui'],
    ['playground/src/uiprobe.ts', 'preact/hooks'],
    ['sources/src/demo/page.tsx', 'node:fs'],
    ['sources/src/demo/page.tsx', '../../../source-kit/src/core/runtime'],
    ['playground/src/page.tsx', '@oevery/qysg-source-kit/testing'],
  ]) {
    expect(await rules(file, `import '${dependency}'`), file).toEqual(['qysg/boundary'])
  }
  for (const [file, code] of [
    ['source-kit/src/core/a.ts', 'export * from \'../app/page\''],
    ['source-kit/src/types/a.ts', 'export type C = import(\'../app/page.ts\').PageContext'],
    ['sources/src/demo/page.tsx', 'import(\'../../../source-kit/src/app/page\')'],
    ['sources/src/demo.ts', 'import(\'@oevery/qysg-source-kit/ui\')'],
  ]) {
    expect(await rules(file, code), code).toEqual(['qysg/boundary'])
  }
})

it('主源按解析目标区分页面与同名业务模块', async ({ onTestFinished }) => {
  const main = 'playground/src/uiprobe.ts'
  for (const suffix of ['', '.js', '.jsx', '.tsx']) {
    expect(await rules(main, `import './library${suffix}'`), suffix).toEqual(['qysg/boundary'])
  }
  expect(await rules(main, 'import type Library from \'./library.js\'')).toEqual([])
  expect(await rules(main, 'import \'../data.js\'')).toEqual([])

  const dirs = temporaryDirectories('qysg-imports-')
  onTestFinished(dirs.cleanup)
  const modulePath = resolve(dirs.create(), 'book')
  writeFileSync(`${modulePath}.ts`, 'export {}')
  writeFileSync(`${modulePath}.tsx`, 'export {}')
  const name = relative(dirname(main), modulePath).replaceAll('\\', '/')
  for (const suffix of ['', '.ts', '.js']) {
    expect(await rules(main, `import '${name}${suffix}'`), suffix).toEqual([])
  }
  expect(await rules(main, `import('${name}.jsx')`)).toEqual(['qysg/boundary'])
})

it('主源和页面按目录及能力区分宿主权限', async () => {
  for (const [file, code] of [
    ['source-kit/src/types/a.ts', 'export type { Q } from \'./index.ts\''],
    ['source-kit/src/app/a.ts', 'window.flutter_inappwebview.callHandler()'],
    ['sources/src/demo/index.ts', 'import type { RatingValue } from \'@oevery/qysg-source-kit/ui\''],
    ['sources/src/demo/pages/helpers.ts', 'import \'./core.ts\'\nimport \'./app.ts\'\ndocument.title'],
  ]) {
    expect(await rules(file, code), file).toEqual([])
  }
  expect(await rules('playground/src/uiprobe.ts', 'document.title')).toContain('no-restricted-globals')
  expect(await rules('source-kit/src/types/a.ts', 'export const value = 1')).toContain('no-restricted-syntax')
  expect(await rules('sources/src/demo.ts', 'document.title')).toContain('no-restricted-globals')
  expect(await rules('sources/src/demo/page.tsx', 'window.flutter_inappwebview.callHandler()')).toContain('no-restricted-globals')
  expect(await rules('playground/src/page.tsx', 'globalThis.fetch("/")')).toContain('no-restricted-globals')
  expect(await rules('sources/src/demo/page.tsx', `
    import { Rating } from '@oevery/qysg-source-kit/ui'
    export const view = <button onClick={() => document.title}><Rating value={4} /></button>
  `)).toEqual([])
})

it('在 Preact 页面报告条件 Hook、遗漏依赖和缺少替代文本的图片', async () => {
  const diagnostics = await rules('sources/src/demo/page.tsx', `
    import { useState, useEffect } from 'preact/hooks'
    export function Page({ title }) {
      useEffect(() => { document.title = title }, [])
      if (title) useState(0)
      return <img src="/cover" />
    }
  `)
  expect(diagnostics).toEqual(expect.arrayContaining([
    'react-hooks/rules-of-hooks',
    'react-hooks/exhaustive-deps',
    'no-restricted-syntax',
  ]))
})

it.each([
  '<span role="img" />',
  '<div onClick={() => 0} />',
])('检查 JSX 交互和可读名称 %s', async (jsx) => {
  expect(await rules('source-kit/src/ui/demo.tsx', jsx)).toContain('no-restricted-syntax')
})

function project(name: string) {
  const file = resolve(name)
  const config = ts.readConfigFile(file, ts.sys.readFile)
  const parsed = ts.parseJsonConfigFileContent(config.config, ts.sys, dirname(file), {}, file)
  expect(parsed.errors).toEqual([])
  expect(parsed.options.strict).toBe(true)
  return parsed
}

it('运行时与工具各自覆盖所属文件，编辑器引用同一组项目', () => {
  const runtime = project('tsconfig.runtime.json')
  const tools = project('tsconfig.node.json')
  const root = project('tsconfig.json')
  expect(root.projectReferences?.map(ref => resolve(ref.path)).sort()).toEqual([
    resolve('tsconfig.node.json'),
    resolve('tsconfig.runtime.json'),
  ])
  const files = globSync(['{source-kit,sources,playground,tests}/**/*.{ts,tsx}', 'vitest*.ts'], {
    exclude: [
      '**/dist/**',
      '**/node_modules/**',
      '**/fixtures/**',
      'source-kit/skills/**',
    ],
  })
  const browserPaths = [
    'source-kit/src/{types,core,presentation,app,ui}/**/*',
    'source-kit/src/index.ts',
    'source-kit/tests/types/**',
    '{sources,playground}/src/**',
    'playground/data.ts',
  ]
  for (const path of files) {
    const domain = browserPaths.some(pattern => matchesGlob(path, pattern))
      ? runtime
      : tools
    expect(domain.fileNames, path).toContain(resolve(path).replaceAll('\\', '/'))
  }
  for (const config of [
    runtime,
    project('sources/tsconfig.json'),
    project('playground/tsconfig.json'),
  ]) {
    expect(config.options.lib).toEqual(['lib.es2022.d.ts', 'lib.dom.d.ts', 'lib.dom.iterable.d.ts'])
    expect(config.options.types).toEqual([])
  }
  const program = ts.createProgram(runtime.fileNames, runtime.options)
  expect(program.getSourceFiles().some(file => file.fileName.includes('/@types/node/'))).toBe(false)
})
