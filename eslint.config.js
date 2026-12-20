import { builtinModules } from 'node:module'
import antfu from '@antfu/eslint-config'

const nodeBuiltins = [
  ...new Set(builtinModules.flatMap(name => [name, `node:${name}`])),
]

export default antfu({
  ignores: [
    'source-kit/templates/**/*',
    'sources/tests/fixtures/**/*',
    '**/dist/**',
    // App 导出会把 HTML 和文本示例标记为 JavaScript，保留导出原文。
    'docs/reference/app/书源规则说明.md',
  ],
  rules: {
    'e18e/prefer-static-regex': 'off',
  },
}, {
  files: ['source-kit/src/node/**/*.ts'],
  rules: {
    'no-console': 'off',
  },
}, {
  files: ['source-kit/src/source-kit/**/*.ts'],
  rules: {
    'no-restricted-imports': [
      'error',
      {
        paths: nodeBuiltins,
        patterns: [
          {
            regex: '^(?:node:|(?:\\.\\.?/)+(?:src/)?(?:app|node|sources)(?:/|$))',
            message: 'source-kit 只能依赖共享类型与标准 DOM 契约，不能反向依赖 App、Node 工具或站点。',
          },
        ],
      },
    ],
    'no-restricted-globals': [
      'error',
      'window',
      'flutterBridge',
      'http',
      'cache',
      'cookie',
      'process',
    ],
  },
}, {
  files: ['source-kit/src/types/**/*.ts'],
  rules: {
    'no-restricted-imports': [
      'error',
      {
        paths: nodeBuiltins,
        patterns: [
          {
            regex: '^(?:node:|(?:\\.\\.?/)+(?:src/)?(?:source-kit|app|node|sources)(?:/|$))',
            message: '共享纯类型不能依赖实现模块。',
          },
        ],
      },
    ],
    'no-restricted-syntax': [
      'error',
      {
        selector: 'ImportDeclaration[importKind!="type"]',
        message: '共享类型只使用 import type，不加载运行时实现。',
      },
      {
        selector: 'ExportNamedDeclaration[exportKind!="type"]',
        message: '共享类型不导出运行时值。',
      },
    ],
  },
}, {
  files: ['sources/src/**/*.ts'],
  rules: {
    'no-restricted-globals': [
      'error',
      'window',
      'document',
      'flutterBridge',
      'http',
      'cache',
      'cookie',
      'process',
      'fetch',
      'XMLHttpRequest',
    ],
    'no-restricted-imports': [
      'error',
      {
        paths: nodeBuiltins,
        patterns: [
          {
            regex: '^(?:node:|@oevery/qysg-source-kit/(?!ui$)|(?:\\.\\.?/)+(?:src/)?(?:node|app|source-kit)(?:/|$))',
            message: '书源只消费 source-kit 与共享类型，不直接导入 App 适配或 Node 工具。',
          },
        ],
      },
    ],
  },
}, {
  files: ['source-kit/src/app/**/*.ts'],
  rules: {
    'no-restricted-imports': [
      'error',
      {
        paths: nodeBuiltins,
        patterns: [
          {
            regex: '^(?:node:|(?:\\.\\.?/)+(?:src/)?(?:node|sources)(?:/|$))',
            message: 'App 适配不能依赖 Node 工具。',
          },
        ],
      },
    ],
  },
})
