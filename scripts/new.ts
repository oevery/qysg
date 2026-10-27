import process from 'node:process'
import { operationMain } from '#src/node/cli'
import { newSource } from '#src/node/new'

const args = process.argv.slice(2)
const pending = args.some(arg => arg.startsWith('--')) ? operationMain(['new', ...args]) : newSource(args[0])
pending.catch((error) => {
  console.error(error)
  process.exitCode = 1
})
