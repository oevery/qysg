import { spawnSync } from 'node:child_process'
import process from 'node:process'

export function runNode(args: string[], cwd: string | URL, timeout: number) {
  const result = spawnSync(process.execPath, args, {
    cwd,
    encoding: 'utf8',
    input: '',
    timeout,
    killSignal: 'SIGKILL',
  })
  if (result.error || result.signal || result.status === null) {
    const command = `node ${args.map(arg => JSON.stringify(arg)).join(' ')}`
    throw new Error([
      `${command} (cwd: ${cwd}, 时限: ${timeout} ms)`,
      `退出码: ${result.status}, 信号: ${result.signal}`,
      `stdout:\n${result.stdout ?? ''}`,
      `stderr:\n${result.stderr ?? ''}`,
    ].join('\n'), { cause: result.error })
  }
  return { status: result.status, stdout: result.stdout, stderr: result.stderr }
}
