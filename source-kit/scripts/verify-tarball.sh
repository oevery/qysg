set -eu

tsc="$PWD/node_modules/.bin/tsc"
modules="$PWD/node_modules"
unpacked=$(mktemp -d)
trap 'rm -rf "$unpacked"' EXIT
tar -xzf "${TARBALL:?set TARBALL to the packed archive}" -C "$unpacked"
ln -s "$PWD/node_modules" "$unpacked/package/node_modules"
skill=skills/qysg-source-authoring
diff -r "../$skill" "$unpacked/package/$skill"
cd "$unpacked/package"
test -s MIGRATION.md
for obsolete in dist/source-kit dist/ui.js dist/ui.d.ts; do
  if test -e "$obsolete"; then
    echo "Obsolete build output: $obsolete" >&2
    exit 1
  fi
done
# Skill 入口与随包手册互相核对，避免在脚本中维护第二份目录。
node --input-type=module - "$skill" <<'JS'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

const root = process.argv[2]
const index = readFileSync(join(root, 'SKILL.md'), 'utf8')
const links = Array.from(index.matchAll(/\]\(references\/([\w.-]+\.md)(?:#[^)]*)?\)/g), match => match[1])
const manuals = readdirSync(join(root, 'references')).filter(name => name.endsWith('.md'))
assert.ok(manuals.length, 'Missing packed skill manuals')
assert.deepEqual(new Set(links), new Set(manuals), 'SKILL.md and packed manuals differ')
for (const name of manuals)
  assert.ok(readFileSync(join(root, 'references', name), 'utf8').trim(), name)
JS
node --input-type=module -e "
  import { defineConfig, defineSource } from '@oevery/qysg-source-kit'
  import { chapterTag, openSettings } from '@oevery/qysg-source-kit'
  if (typeof openSettings !== 'function' || chapterTag({ wordCount: 1 }) !== '1 字') process.exit(1)
  import { runSource } from '@oevery/qysg-source-kit/testing'
  if (typeof defineConfig !== 'function' || typeof defineSource !== 'function' || typeof runSource !== 'function') process.exit(1)
"
node bin/qysg.mjs source help

# 只通过打包后的公开入口检查外部项目的类型推断。
mkdir -p "$unpacked/consumer/node_modules/@oevery"
ln -s "$unpacked/package" "$unpacked/consumer/node_modules/@oevery/qysg-source-kit"
cd "$unpacked/consumer"
cat > consumer.mts <<'TS'
import type { PageOptions, SettingsValues, SourceContext, SourceDefinition } from '@oevery/qysg-source-kit'
import { find } from '@oevery/qysg-source-kit'
import type { OpenSettingsOptions } from '@oevery/qysg-source-kit'
import { runSource, replaySource, type Scenario, type Operation, type RunOptions, type RunResult } from '@oevery/qysg-source-kit/testing'

declare const ctx: SourceContext, source: SourceDefinition, opts: RunOptions
const baseUrl = 'https://example.org/api'
const group = find.settings({ address: find.input({ title: '地址' }) })
const settings: OpenSettingsOptions<typeof group.fields> = {
  title: '设置', page: 'settings',
  savedMessage: (values: SettingsValues<typeof group.fields>) => values.address,
}
const request: PageOptions = { method: 'GET' }
ctx.fetchPage(baseUrl, request)
const api = ctx.http.create({ baseUrl })
const reader = ctx.http.create({ baseUrl, session: { page: '/', tokenKey: 'test' } })
const headers = (await api('/books')).headers
// @ts-expect-error 会话响应仅提供状态码和文本。
const unavailable = (await reader('/me')).headers
const operation: Operation = 'getContent'
const run: Promise<RunResult<'getContent'>> = runSource(source, operation, { chapterId: '1' }, opts)
const content = await run
if (content.status === 'success') content.data.trim()
declare const scenario: Scenario
const result: RunResult = await replaySource(source, scenario)
if (result.status === 'success' && result.operation === 'content') result.data.trim()
// @ts-expect-error 书籍地址不能代替章节标识。
runSource(source, 'getContent', { bookUrl: '1' })
const help = await runSource(source, 'getHelp', {}, opts)
if (help.status === 'success') help.data.trim()
// @ts-expect-error 业务输入不能混入运行选项。
runSource(source, 'getContent', { chapterId: '1', profile: true })
declare const dynamic: 'getBook' | 'getContent', mixed: 'getHelp' | 'getContent'
// @ts-expect-error 先收窄操作名，再传入对应的业务字段。
runSource(source, dynamic, { chapterId: '1' })
// @ts-expect-error 混合操作也需要明确的输入。
runSource(source, mixed, undefined, opts)
// @ts-expect-error 无参操作的第三个参数是空对象。
runSource(source, 'getHelp', { profile: true })
TS
"$tsc" --noEmit --strict --target ES2022 --module NodeNext consumer.mts

# 通过已打包的 CLI 解析独立项目、页面和内联样式。
mkdir src
echo '{"type":"module"}' > package.json
cat > qysg.config.ts <<'TS'
export default { baseUrl: 'https://example.org' }
TS
cat > src/demo.ts <<'TS'
import { defineSource } from '@oevery/qysg-source-kit'
export default defineSource({ id: 'demo', name: '示例', url: 'https://example.org', operations: {} })
TS
node "$unpacked/package/bin/qysg.mjs" build
test -s dist/html/demo.html
ln -s "$modules/preact" node_modules/preact
cat > src/demo.ts <<'TS'
import { defineSource } from '@oevery/qysg-source-kit'
export default defineSource({
  id: 'demo', name: '示例', url: 'https://example.org', operations: {},
  pages: { browse: './browse.tsx' },
  actions: { async show(ctx) { await ctx.page.open('browse', { title: '浏览' }) } },
})
TS
cat > src/browse.tsx <<'TS'
import { BookCard, BrowsePage, Rating, Select, Sheet, useSource } from '@oevery/qysg-source-kit/ui'
import { useRef } from 'preact/hooks'
export default function Browse() {
  const dialog = useRef<HTMLDialogElement>(null)
  const { notify } = useSource()
  return <BrowsePage title="PackedBrowse"
    header={<Select label="排序" options={{ recent: '最近更新' }} value="recent" onChange={value => notify(value)} />}
    card={(book, actions) => <BookCard book={book} {...actions}><Rating value={8.6} max={10} compact /></BookCard>}
    footer={<Sheet title="PackedSheet" dialogRef={dialog}><button onClick={() => notify('OK')}>OK</button></Sheet>}
    load={async () => ({ items: [], hasMore: false })} />
}
TS
"$tsc" --noEmit --strict --target ES2022 --module ESNext --moduleResolution bundler --jsx react-jsx --jsxImportSource preact src/demo.ts src/browse.tsx
node "$unpacked/package/bin/qysg.mjs" build
grep -q PackedBrowse dist/html/demo.html
grep -q -- '--qysg-accent' dist/html/demo.html
