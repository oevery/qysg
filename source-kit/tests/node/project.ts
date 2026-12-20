import { cpSync, mkdirSync, mkdtempSync, readdirSync, rmSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const repo = fileURLToPath(new URL('../../../', import.meta.url))
export const exampleRoot = join(repo, 'sources')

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

export function copyTestProject(directory: string, paths: readonly string[], copyKit = false) {
  for (const path of paths)
    cpSync(join(exampleRoot, path), join(directory, path), { recursive: true })
  const modules = join(repo, 'node_modules')
  if (!copyKit) {
    symlinkSync(modules, join(directory, 'node_modules'), 'dir')
    return
  }
  // Fault-injection tests edit package templates and symlink package inputs.
  const localKit = join(directory, 'kit')
  for (const path of [
    'src',
    'bin',
    'templates',
    'package.json',
  ])
    cpSync(join(repo, 'source-kit', path), join(localKit, path), { recursive: true })
  const localModules = join(directory, 'node_modules')
  mkdirSync(join(localModules, '@oevery'), { recursive: true })
  for (const entry of readdirSync(modules).filter(entry => !entry.startsWith('.') && entry !== '@oevery'))
    symlinkSync(join(modules, entry), join(localModules, entry), 'dir')
  symlinkSync(join(repo, 'source-kit/node_modules'), join(localKit, 'node_modules'), 'dir')
  symlinkSync(localKit, join(localModules, '@oevery/qysg-source-kit'), 'dir')
}
