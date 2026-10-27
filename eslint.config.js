import { builtinModules } from 'node:module'
import antfu from '@antfu/eslint-config'

const nodeBuiltins = [...new Set(builtinModules.flatMap(name => [name, `node:${name}`]))]

export default antfu({
  ignores: ['src/node/templates/**/*', 'tests/fixtures/**/*'],
  rules: {
    'e18e/prefer-static-regex': 'off',
  },
}, {
  files: ['src/node/**/*.ts'],
  rules: {
    'no-console': 'off',
  },
}, {
  files: ['src/core/**/*.ts'],
  rules: {
    'no-restricted-imports': ['error', {
      paths: nodeBuiltins,
      patterns: [{
        regex: '^(?:node:|#src/(?:app|node|sources)(?:/|$)|(?:\\.\\.?/)+(?:src/)?(?:app|node|sources)(?:/|$))',
        message: 'core 只能依赖核心与标准 DOM 契约，不能反向依赖 App、Node 工具或站点。',
      }],
    }],
    'no-restricted-globals': ['error', 'window', 'flutterBridge', 'http', 'cache', 'cookie', 'process'],
  },
}, {
  files: ['src/sources/**/*.ts'],
  rules: {
    'no-restricted-globals': ['error', 'window', 'document', 'flutterBridge', 'http', 'cache', 'cookie', 'process', 'fetch', 'XMLHttpRequest'],
    'no-restricted-imports': ['error', {
      paths: nodeBuiltins,
      patterns: [{
        regex: '^(?:node:|#src/(?:node|app)(?:/|$)|(?:\\.\\.?/)+(?:src/)?(?:node|app)(?:/|$))',
        message: '书源只消费 core 的操作契约，不直接导入 App 适配或 Node 工具。',
      }],
    }],
  },
}, {
  files: ['src/app/**/*.ts'],
  rules: {
    'no-restricted-imports': ['error', {
      paths: nodeBuiltins,
      patterns: [{
        regex: '^(?:node:|#src/node(?:/|$)|(?:\\.\\.?/)+(?:src/)?node(?:/|$))',
        message: 'App 适配不能依赖 Node 工具。',
      }],
    }],
  },
})
