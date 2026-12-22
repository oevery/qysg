import process from 'node:process'
import { defineConfig } from '@oevery/qysg-source-kit'
import { author, homepage } from './package.json'

const pagesUrl = 'https://qysg.pages.dev'
const baseUrl = process.env.QYSG_BASE_URL || pagesUrl

export default defineConfig({
  baseUrl,
  cleanUrls: baseUrl === pagesUrl || baseUrl.startsWith(`${pagesUrl}/`),
  homepage,
  sourceDefaults: { author },
})
