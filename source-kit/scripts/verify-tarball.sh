set -eu

unpacked=$(mktemp -d)
trap 'rm -rf "$unpacked"' EXIT
tar -xzf "${TARBALL:?set TARBALL to the packed archive}" -C "$unpacked"
ln -s "$PWD/node_modules" "$unpacked/package/node_modules"
cd "$unpacked/package"
node --input-type=module -e "
  import { defineSource } from '@oevery/qysg-source-kit'
  import { runSource } from '@oevery/qysg-source-kit/testing'
  if (typeof defineSource !== 'function' || typeof runSource !== 'function') process.exit(1)
"
node bin/qysg.mjs source help
