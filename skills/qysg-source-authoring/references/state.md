# 状态与并发

只在一次操作内使用的值放在局部变量。短期票据用内存 Store，业务必须跨实例恢复时再指定 `persist.pick`。站点在 WebView 内管理登录和续期时，直接使用[会话请求](http.md#登录态)。原生设置继续使用对应控件的设置键。

## 实例内复用

在模块顶层用唯一 ID 定义一次。在每次操作中传入当前的 `ctx`，用稳定且数量有限的 `scope` 区分线路或账号。下例由调用者提供取得有效票据的 `issue` 函数，过期时间使用毫秒时间戳。

```ts
import type { SourceContext } from '@oevery/qysg-source-kit'
import { defineStore } from '@oevery/qysg-source-kit'

const useTicket = defineStore('reading', {
  state: () => ({ value: '', expiresAt: 0 }),
})

async function ticketFor(
  ctx: SourceContext,
  scope: string,
  issue: () => Promise<{ value: string, expiresAt: number }>,
) {
  const ticket = await useTicket(ctx, scope)
  if (ticket.value && ticket.expiresAt > Date.now())
    return ticket.value
  return ticket.$singleFlight('issue', async (current) => {
    const next = await issue()
    await current.$patch(next)
    return next.value
  })
}
```

`$singleFlight` 只合并同键且时间重叠的任务，键应对应相同输入和返回类型。成功或失败后释放。切换身份时对旧作用域调用 `await ticket.$reset()`。任务内用参数 `current` 提交，重置后迟到的提交会报告 `cancelled`。

服务端明确拒绝某张票据时，先撤销请求实际使用的值，再调用 `ticketFor`。这样刷新期间的预读会加入补取，迟到的旧拒票也能保留新票。用票据值标识这次请求，Store 会复制传入的对象。

```ts
async function rejectTicket(ctx: SourceContext, scope: string, rejectedValue: string) {
  const ticket = await useTicket(ctx, scope)
  await ticket.$patch(current => current.value === rejectedValue
    ? { value: '', expiresAt: 0 }
    : {})
}
```

默认把失败交给调用者。确认取票可以安全重做时，第三个参数可传 `{ retryOnOwnerCancel: true }`。发起者取消或超时后，等待者按各自的剩余预算合并补取一次。原生请求可能迟到，使用一次性刷新凭据时请按站点协议处理。

## 选择恢复字段

```ts
import { defineStore } from '@oevery/qysg-source-kit'

const useCatalog = defineStore('catalog', {
  state: () => ({ route: '', visits: 0, recent: '' }),
  persist: {
    pick: ['route', 'visits'],
    version: 1
  },
})
```

在操作内调用 `const catalog = await useCatalog(ctx)`。同一实例和作用域共享初始化，首次读取中断时其他回调可合并补读一次。读取 `catalog.route` 得到最新提交值，解构会保留读取时的值。状态用普通对象和数组，字段在 `state()` 中给出默认值，更新嵌套数据时替换该字段。`Date` 等特殊对象会触发 `operation / store.state`，保存有效期时可用毫秒时间戳。

- `await catalog.$patch({ route, recent })` 合并字段。选中字段变化时，将整组字段作为一份 JSON 快照写入源内 Cache，一次提交只写一次。写入失败时保留已发布的内存状态。
- 并发累加用 `await catalog.$patch(state => ({ visits: state.visits + 1 }))`。同步函数在队列中读取最新状态。网络请求放在更新函数外。
- `await catalog.$reload()` 重新读取选中字段并保留 `recent`。快照缺失或版本变化时选中字段回到默认值。字段的业务类型由书源校验，变更结构时提高版本。
- `await catalog.$reset()` 移除快照并恢复全部默认值。主源、独立页面和重建的运行时各有自己的内存。更新队列只协调同一实例，跨实例共享数据时由一个入口负责写入，其余入口在需要时重新读取。
- 首次读取报告 `parse / store.snapshot` 时，可以重新读取。确定要丢弃损坏快照时，直接调用 `await useCatalog.$reset(ctx)`。使用了作用域的 Store 需传入相同的第二个参数。

App 回调超时或因其他任务失败而提前结束时，已经确认的写入会同步到内存。在途的原生写入仍可能完成。同一实例中，该作用域后续写入、重置和重读会等待原操作及条件补偿结束。原生一直没有回调时，后续等待也会在各自的截止时间结束。其他作用域和内存 Store 可继续使用。

书源自行刷新登录态时，按需要将访问令牌、刷新令牌和有效期放在同一份快照中，轮换成功后一起更新。源内 Cache 使用字符串，持久化字段须可用 JSON 往返。凭据留在受控存储中，样本和诊断使用脱敏数据。

Node 场景回放使用本次运行独立的 Cache。测试跨实例恢复时，为两次 `createRuntime` 或非回放的 `runSource` 注入同一份 `cache` 服务，保留各自独立的内存。

## 独立任务与分页

`await ctx.parallel(urls, url => ctx.fetchPage(url), { concurrency: 3 })` 按输入顺序分批启动任务，整批完成再派发下一批，返回值保持输入顺序。并发数默认 3，须为正整数。任一任务失败后停止启动后续批次，已发出的请求可能继续完成。

已知目录各页地址时用 [chapterPages](parsing.md#详情与目录) 合并去重。下一页地址取决于当前响应时用 `next` 逐页读取。
