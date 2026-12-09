import { realpathSync } from 'node:fs'
import { join, resolve } from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'

export const ROOT = realpathSync(resolve(process.env.QYSG_PROJECT_ROOT ?? '.'))
export const KIT_ROOT = realpathSync(fileURLToPath(new URL('../../', import.meta.url)))
export const SOURCES_DIR = join(ROOT, 'src')
export const TEMPLATES_DIR = join(KIT_ROOT, 'templates')
export const FIXTURES_DIR = join(ROOT, 'tests', 'fixtures')
export const SEEDS_DIR = join(ROOT, 'tests', 'seeds')
