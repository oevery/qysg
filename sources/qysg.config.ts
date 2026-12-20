import process from 'node:process'
import { defineConfig } from '@oevery/qysg-source-kit'
import { author, homepage } from './package.json'

export default defineConfig({
  baseUrl: process.env.QYSG_BASE_URL || 'https://qysg.pages.dev',
  homepage,
  sourceDefaults: { author },
})
