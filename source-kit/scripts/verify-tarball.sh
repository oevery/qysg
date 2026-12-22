set -eu

tsc="$PWD/node_modules/.bin/tsc"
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
  import { chapterTag, openSettings } from '@oevery/qysg-source-kit/ui'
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
import { type CommunityPageOptions, type OpenSettingsOptions, page, tabs, text, type UiPageOptions } from '@oevery/qysg-source-kit/ui'
import { runSource, type RunOptions, type RunResult } from '@oevery/qysg-source-kit/testing'

declare const ctx: SourceContext, source: SourceDefinition, opts: RunOptions
const baseUrl = 'https://example.org/api'
const ui: UiPageOptions = { title: '示例' }
page({ ...ui, body: tabs([{ id: 'info', label: '详情', content: [null, [text('简介')]] }]) })
const group = find.settings({ address: find.input({ title: '地址' }) })
const settings: OpenSettingsOptions<typeof group.fields> = {
  ...ui,
  savedMessage: (values: SettingsValues<typeof group.fields>) => values.address,
}
const community: CommunityPageOptions = { ...ui, tabs: [{ id: 'extra', content: null }] }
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
