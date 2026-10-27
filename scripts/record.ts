import process from 'node:process'
import { operationMain } from '#src/node/cli'

void operationMain(process.argv.slice(2), true)
