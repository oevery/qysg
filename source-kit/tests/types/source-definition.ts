// 仅由 pnpm typecheck:runtime 编译检查，不作为运行脚本。
import type { APP_OPERATIONS } from '../../src/app/protocol'
import type { SourceDefinition } from '../../src/types/index'
import { installApp } from '../../src/app/install'
import { defineSource } from '../../src/source-kit/index'

const meta = { id: 'type-contract', name: '类型契约', url: 'https://example.com' }
const internal = defineSource({
  ...meta,
  operations: {
    getHelp: () => '内部帮助',
  },
})
defineSource({
  ...meta,
  // @ts-expect-error 顶层旧函数配置已退出生产接口。
  gethelp: () => '旧源帮助',
})
defineSource({
  ...meta,
  operations: {
    // @ts-expect-error 作者只能在 operations 中使用新操作名。
    getfinds: async () => [],
  },
})
defineSource({
  ...meta,
  operations: {
    // @ts-expect-error 搜索只接受一个具名输入。
    search: async (_ctx, _keyword: string, _page: number) => [],
  },
})

installApp(internal)

defineSource({
  ...internal,
  // @ts-expect-error 展开内部定义后，不能再添加旧式顶层函数。
  gethelp: () => '不会被安装的帮助',
})
defineSource({
  ...meta,
  // @ts-expect-error 旧函数不能混入内部操作定义。
  gethelp: () => '旧函数',
  operations: {
    getHelp: () => '混合帮助',
  },
})
installApp({
  ...internal,
  // @ts-expect-error 绕过工厂也不能把混合配置交给 App 安装器。
  gethelp: () => '不会被安装的帮助',
})

// App 协议归位后，纯源契约仍需逐个拒绝全部旧顶层字段。
type ReservedField = keyof typeof APP_OPERATIONS | 'pay' | 'getttsurl' | 'callbackjs'
const legacyFields: Record<ReservedField, never> = {} as Required<Pick<SourceDefinition, ReservedField>>
void legacyFields

// 原有结构类型允许变量携带非协议附加字段，不额外收紧为 exact-key。
const annotated = {
  ...meta,
  annotation: true,
  operations: {
    getHelp: () => '内部帮助',
  },
}
defineSource(annotated)
installApp(annotated)
