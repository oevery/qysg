// 仅由 pnpm typecheck:runtime 编译检查，不作为运行脚本。
import type { FlutterJSBridge } from '../../src/app/bridge'
import type { Q, SourceContext } from '../../src/types/index'
import { bookList } from '../../src/source-kit/index'

declare const ctx: SourceContext
declare const document: Q
declare const bridge: FlutterJSBridge

ctx.fetchPage('https://example.com', 'list')
// @ts-expect-error 原生数字不能进入共享运行上下文。
ctx.fetchPage('https://example.com', 0)
bridge.text(0, '兼容原生入口')
// @ts-expect-error 具名调试须先经过 App 安装边界映射。
bridge.text('list', '不能直接传给原生')

bookList(ctx, document, () => ({ name: '', bookUrl: '' }), { container: 'main', items: 'a', containerField: 'search.list', invalid: 'skip' })
// @ts-expect-error 拒绝坏条目时必须显式声明条目诊断字段。
bookList(ctx, document, () => ({ name: '', bookUrl: '' }), { container: 'main', items: 'a', containerField: 'search.list', invalid: 'error' })
