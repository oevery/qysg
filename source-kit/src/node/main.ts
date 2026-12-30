import { parseArgs } from 'node:util'
import { buildSources } from './build.ts'
import { operationMain } from './cli.ts'
import { newSource } from './new.ts'

export async function main([command, ...args]: string[]) {
  if (command === 'build') {
    const { values } = parseArgs({
      args,
      options: {
        outdir: { type: 'string' },
        profile: { type: 'boolean' },
      },
    })
    const output = await buildSources({ outdir: values.outdir })
    if (values.profile) {
      console.log(JSON.stringify({
        version: 1,
        sources: output.metas.map(({ id }) => ({
          id,
          ...output.artifacts.get(id)!.sizes,
        })),
        warnings: output.warnings,
      }))
      return
    }
    for (const meta of output.metas) console.log(`✓ ${meta.name} (${meta.id})`)
    for (const warning of output.warnings) console.warn(warning)
    console.log(`Done! ${output.metas.length} source(s) → ${output.outdir}/`)
    return
  }
  if (command === 'new' && !args.some(arg => arg.startsWith('--')))
    return newSource(args[0])
  if (command === 'record')
    return operationMain(args, true)
  return operationMain(command === 'source'
    ? args
    : [command ?? 'help', ...args])
}
