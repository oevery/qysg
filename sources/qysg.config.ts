import { defineConfig } from '@oevery/qysg-source-kit'
import { author, homepage } from './package.json'

export default defineConfig({
  baseUrl: 'https://qysg.pages.dev',
  homepage,
  sourceDefaults: { author },
})
