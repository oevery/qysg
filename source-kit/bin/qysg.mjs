#!/usr/bin/env node
import { resolve } from 'node:path'
import process from 'node:process'
import 'tsx/esm'

async function run() {
  const args = process.argv.slice(2)
  if (args[0] === '--project') {
    const [, project] = args.splice(0, 2)
    if (!project)
      throw new Error('--project 需要项目目录')
    process.env.QYSG_PROJECT_ROOT = resolve(project)
  }
  const { main } = await import('@oevery/qysg-source-kit/cli')
  await main(args)
}

run().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
