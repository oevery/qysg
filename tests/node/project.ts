import { cpSync, mkdtempSync, rmSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ROOT } from '#src/node/paths'

export function temporaryDirectories(prefix: string) {
  const directories: string[] = []
  return {
    create() {
      const directory = mkdtempSync(join(tmpdir(), prefix))
      directories.push(directory)
      return directory
    },
    cleanup() {
      for (const directory of directories.splice(0))
        rmSync(directory, { recursive: true, force: true })
    },
  }
}

export function copyTestProject(directory: string, paths: readonly string[]) {
  for (const path of paths)
    cpSync(join(ROOT, path), join(directory, path), { recursive: true })
  symlinkSync(join(ROOT, 'node_modules'), join(directory, 'node_modules'), 'dir')
}
