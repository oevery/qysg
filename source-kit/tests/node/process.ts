import type { verifySource } from '../../src/node/verify'
import { spawnSync } from 'node:child_process'
import process from 'node:process'

export const processTimeout = 30_000
export const integrationTimeout = 120_000

export function runNode(args: string[], cwd: string | URL) {
  const result = spawnSync(process.execPath, args, {
    cwd,
    encoding: 'utf8',
    input: '',
    timeout: processTimeout,
    killSignal: 'SIGKILL',
  })
  if (result.error || result.signal || result.status === null) {
    const command = `node ${args.map(arg => JSON.stringify(arg)).join(' ')}`
    throw new Error([
      `${command} (cwd: ${cwd}, 时限: ${processTimeout} ms)`,
      `退出码: ${result.status}, 信号: ${result.signal}`,
      `stdout:\n${result.stdout ?? ''}`,
      `stderr:\n${result.stderr ?? ''}`,
    ].join('\n'), { cause: result.error })
  }
  return { status: result.status, stdout: result.stdout, stderr: result.stderr }
}

export type VerifyReport = Awaited<ReturnType<typeof verifySource>>

export function runCli(project: string, args: string[], { command = 'source', preload }: { command?: string, preload?: string } = {}) {
  const child = runNode([
    ...(preload
      ? ['--import', preload]
      : []),
    '--import',
    'tsx',
    'node_modules/@oevery/qysg-source-kit/bin/qysg.mjs',
    command,
    ...args,
  ], project)
  return {
    exit: child.status,
    report: JSON.parse(child.stdout),
    stderr: child.stderr,
  }
}

export function runVerify(project: string, args: string[]): { exit: number, report: VerifyReport, stderr: string } {
  return runCli(project, ['verify', ...args])
}
