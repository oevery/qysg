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
for manual in SKILL.md references/getting-started.md references/http.md references/ui.md references/offline-verification.md; do
  test -s "$skill/$manual" || { echo "Missing packed skill file: $skill/$manual" >&2; exit 1; }
done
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
import { runSource, type RunOptions, type RunResult } from '@oevery/qysg-source-kit/testing'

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
const run: Promise<RunResult> = runSource(source, 'content', ['1'], opts)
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
  pages: { library: './library.tsx' },
  actions: { async show(ctx) { await ctx.page.open('library', { title: '书库' }) } },
})
TS
cat > src/library.tsx <<'TS'
import { BookCard, LibraryPage, Rating, Select, Sheet, useSource } from '@oevery/qysg-source-kit/ui'
import { useRef } from 'preact/hooks'
export default function Library() {
  const dialog = useRef<HTMLDialogElement>(null)
  const { notify } = useSource()
  return <LibraryPage title="PackedLibrary"
    header={<Select label="排序" options={{ recent: '最近更新' }} value="recent" onChange={value => notify(value)} />}
    card={(book, actions) => <BookCard book={book} {...actions}><Rating value={8.6} max={10} compact /></BookCard>}
    footer={<Sheet title="PackedSheet" dialogRef={dialog}><button onClick={() => notify('OK')}>OK</button></Sheet>}
    load={async () => ({ items: [], hasMore: false })} />
}
TS
"$tsc" --noEmit --strict --target ES2022 --module ESNext --moduleResolution bundler --jsx react-jsx --jsxImportSource preact src/demo.ts src/library.tsx
node "$unpacked/package/bin/qysg.mjs" build
grep -q PackedLibrary dist/html/demo.html
grep -q -- '--qysg-accent' dist/html/demo.html
