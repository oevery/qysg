import process from 'node:process'
import { parseArgs } from 'node:util'
import { buildSources } from '#src/node/build'

async function main() {
  const { values } = parseArgs({ options: { outdir: { type: 'string' } } })
  const result = await buildSources({ outdir: values.outdir })
  for (const meta of result.metas)
    console.log(`✓ ${meta.name} (${meta.id})`)
  for (const warning of result.warnings)
    console.warn(warning)
  console.log(`\nDone! ${result.metas.length} source(s) → ${result.outdir}/`)
}

main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
