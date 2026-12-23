import { isBuiltin } from 'node:module'
import { dirname, relative, resolve, sep } from 'node:path'
import antfu from '@antfu/eslint-config'
import reactHooks from 'eslint-plugin-react-hooks'
import ts from 'typescript'

const base = await antfu({
  ignores: [
    'source-kit/templates/**/*.ejs',
    'sources/tests/fixtures/**/*',
    '**/dist/**',
    // App 导出会把 HTML 和文本示例标记为 JavaScript，保留导出原文。
    'docs/reference/app/书源规则说明.md',
  ],
  rules: {
    'e18e/prefer-static-regex': 'off',
  },
})
const defaults = base.find(config => config.name === 'antfu/javascript/rules').rules
const sdk = '@oevery/qysg-source-kit'
const modules = 'source-kit/src/**/*.{ts,tsx}'
const consumers = ['{sources,playground}/src/**/*.{ts,tsx}', 'playground/data.ts']
const pages = ['{sources,playground}/src/**/*.tsx', '{sources,playground}/src/**/pages/**/*.ts']
const tools = ['source-kit/src/{node,vite}/**/*.{ts,tsx}', 'source-kit/src/testing.ts']
const host = [
  'flutterBridge',
  'flutter_inappwebview',
  'http',
  'cache',
  'cookie',
  'fetch',
  'XMLHttpRequest',
]

function globals(...names) {
  return [
    'error',
    {
      globals: [
        ...defaults['no-restricted-globals'].slice(1),
        'process',
        'Buffer',
        ...names,
      ],
      checkGlobalObject: true,
    },
  ]
}

// SDK 内按目标目录判断层级，允许同层 index 和 UI 使用页面启动适配。
const dependencies = {
  types: ['types'],
  core: ['types', 'core'],
  presentation: ['types', 'core', 'presentation'],
  index: ['types', 'core', 'presentation'],
  app: ['types', 'core', 'presentation', 'app'],
  ui: ['types', 'core', 'presentation', 'ui'],
}

function projectPath(file) {
  return relative(import.meta.dirname, file).split(sep).join('/')
}

function sdkLayer(path) {
  return /^source-kit\/src\/([^/.]+)/.exec(path)?.[1]
}

function isPageImport(file, name, target) {
  if (target.split('/').includes('pages') || target.endsWith('.tsx'))
    return true
  // 同名模块的 .js 和 .jsx 引用有不同的扩展名优先级。
  const { resolvedModule } = ts.resolveModuleName(name, file, {
    moduleResolution: ts.ModuleResolutionKind.Bundler,
  }, ts.sys)
  return resolvedModule?.extension === ts.Extension.Tsx
}

function allowed(role, file, name, typeOnly) {
  const local = name.startsWith('.') || name.startsWith('/')
  const target = local
    ? projectPath(resolve(dirname(file), name))
    : name
  if (role === 'tools')
    return !/^(?:sources|playground)\//.test(target)
  if (isBuiltin(name) || /^(?:node:|vite(?:\/|$))/.test(name))
    return false
  if (/^preact(?:\/|$)/.test(name))
    return role === 'page' || role === 'ui'

  if (role === 'source' || role === 'page') {
    if (name.startsWith(`${sdk}/`))
      return name === `${sdk}/ui` && (role === 'page' || typeOnly)
    if (!local)
      return true
    if (target.startsWith('source-kit/'))
      return false
    return role === 'page' || typeOnly || !isPageImport(file, name, target)
  }

  if (!local)
    return name !== sdk && !name.startsWith(`${sdk}/`)
  if (role === 'ui' && /^source-kit\/src\/app\/page(?:\.ts)?$/.test(target))
    return true
  return dependencies[role]?.includes(sdkLayer(target)) ?? false
}

const boundary = {
  meta: {
    schema: [
      { type: 'string' },
    ],
  },
  create(context) {
    const role = context.options[0] ?? sdkLayer(projectPath(context.filename))
    return {
      'ImportDeclaration, ExportNamedDeclaration, ExportAllDeclaration, ImportExpression, TSImportType': function (node) {
        const source = node.source
        const name = source?.type === 'TemplateLiteral' && !source.expressions.length
          ? source.quasis[0].value.cooked
          : source?.value
        if (typeof name !== 'string')
          return
        const typeOnly = node.type === 'TSImportType' || node.importKind === 'type' || node.exportKind === 'type'
          || (node.specifiers?.length > 0 && node.specifiers.every(item => item.importKind === 'type' || item.exportKind === 'type'))
        if (!allowed(role, context.filename, name, typeOnly)) {
          context.report({
            node: source,
            message: role === 'source'
              ? '主源不能加载 {{name}}。通过 pages 声明页面，类型请使用 import type。'
              : '模块 {{role}} 不能依赖 {{name}}。',
            data: { role, name },
          })
        }
      },
    }
  },
}

export default [
  ...base,
  {
    files: [modules, ...consumers],
    plugins: {
      qysg: {
        rules: { boundary },
      },
    },
    rules: { 'qysg/boundary': 'error' },
  },
  {
    files: tools,
    rules: {
      'no-console': 'off',
      'qysg/boundary': ['error', 'tools'],
    },
  },
  {
    files: [modules, ...consumers],
    ignores: tools,
    rules: {
      'no-restricted-globals': globals(...host, 'window', 'document'),
    },
  },
  {
    files: ['source-kit/src/app/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-globals': globals(),
    },
  },
  {
    files: consumers,
    rules: {
      'qysg/boundary': ['error', 'source'],
    },
  },
  {
    files: pages,
    rules: {
      'qysg/boundary': ['error', 'page'],
    },
  },
  {
    files: ['source-kit/src/types/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-syntax': [
        ...defaults['no-restricted-syntax'],
        {
          selector: 'ImportDeclaration[importKind!="type"]',
          message: '共享类型只使用 import type。',
        },
        {
          selector: ':matches(ExportNamedDeclaration, ExportAllDeclaration)[exportKind!="type"], ExportDefaultDeclaration',
          message: '共享类型不导出运行时值。',
        },
      ],
    },
  },
  {
    files: ['source-kit/src/ui/**/*.{ts,tsx}', ...pages],
    plugins: { 'react-hooks': reactHooks },
    rules: {
      'no-restricted-globals': globals(...host),
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'error',
      'no-restricted-syntax': [
        ...defaults['no-restricted-syntax'],
        {
          selector: 'JSXOpeningElement[name.name="img"]:not(:has(JSXAttribute[name.name="alt"])):not(:has(JSXSpreadAttribute))',
          message: '图片需要 alt，装饰图片使用 alt=""。',
        },
        {
          selector: 'JSXOpeningElement[name.name=/^(div|span)$/]:has(JSXAttribute[name.name="onClick"]):not(:has(JSXAttribute[name.name=/^onKey(Down|Up)$/]))',
          message: '优先使用 button，非原生交互元素需要键盘操作。',
        },
        {
          selector: 'JSXOpeningElement:has(JSXAttribute[name.name="role"][value.value="img"]):not(:has(JSXAttribute[name.name=/^aria-label(ledby)?$/]))',
          message: '图形评分等 role="img" 元素需要可读名称。',
        },
      ],
    },
  },
]
