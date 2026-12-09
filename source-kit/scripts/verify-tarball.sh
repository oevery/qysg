set -eu

unpacked=$(mktemp -d)
trap 'rm -rf "$unpacked"' EXIT
tar -xzf "${TARBALL:?set TARBALL to the packed archive}" -C "$unpacked"
ln -s "$PWD/node_modules" "$unpacked/package/node_modules"
skill=skills/qysg-source-authoring
diff -r "../$skill" "$unpacked/package/$skill"
cd "$unpacked/package"
test -s MIGRATION.md
for manual in SKILL.md references/getting-started.md references/offline-verification.md; do
  test -s "$skill/$manual" || { echo "Missing packed skill file: $skill/$manual" >&2; exit 1; }
done
node --input-type=module -e "
  import { defineConfig, defineSource } from '@oevery/qysg-source-kit'
  import { runSource } from '@oevery/qysg-source-kit/testing'
  if (typeof defineConfig !== 'function' || typeof defineSource !== 'function' || typeof runSource !== 'function') process.exit(1)
"
node bin/qysg.mjs source help
