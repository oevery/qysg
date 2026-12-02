// 仅由 pnpm typecheck:runtime 编译检查，不作为运行脚本。
import type { SourceFunctions } from '../../src/app/protocol'
import type { SourceDefinition } from '../../src/types/index'
import { installApp } from '../../src/app/install'
import { defineSource } from '../../src/source-kit/index'

const meta = { id: 'type-contract', name: '类型契约', url: 'https://example.com' }
const internal = defineSource({ ...meta, operations: { gethelp: () => '内部帮助' } })
// @ts-expect-error 顶层旧函数配置已退出生产接口。
defineSource({ ...meta, gethelp: () => '旧源帮助' })

installApp(internal)

// @ts-expect-error 展开内部定义后，不能再添加旧式顶层函数。
defineSource({ ...internal, gethelp: () => '不会被安装的帮助' })
// @ts-expect-error 旧函数不能混入内部操作定义。
defineSource({ ...meta, gethelp: () => '旧函数', operations: { gethelp: () => '混合帮助' } })
// @ts-expect-error 绕过工厂也不能把混合配置交给 App 安装器。
installApp({ ...internal, gethelp: () => '不会被安装的帮助' })

// App 协议归位后，纯源契约仍需逐个拒绝全部旧顶层字段。
const legacyFields: Record<keyof SourceFunctions, never> = {} as Required<Pick<SourceDefinition, keyof SourceFunctions>>
void legacyFields

// 原有结构类型允许变量携带非协议附加字段，不额外收紧为 exact-key。
const annotated = { ...meta, annotation: true, operations: { gethelp: () => '内部帮助' } }
defineSource(annotated)
installApp(annotated)
