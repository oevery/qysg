// 仅由 pnpm typecheck:runtime 编译检查，不作为运行脚本。
import { installApp } from '#src/app/install'
import { defineSource } from '#src/core/source'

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
