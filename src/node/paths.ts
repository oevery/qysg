import { realpathSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

export const ROOT = realpathSync(fileURLToPath(new URL('../../', import.meta.url)))
export const SOURCES_DIR = join(ROOT, 'src', 'sources')
export const TEMPLATES_DIR = join(ROOT, 'src', 'node', 'templates')
export const FIXTURES_DIR = join(ROOT, 'tests', 'fixtures')
