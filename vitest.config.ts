import { defineConfig } from 'vitest/config'

export default defineConfig({
  oxc: {
    jsx: { runtime: 'automatic', importSource: 'preact' },
  },
  test: {
    environment: 'happy-dom',
    include: [
      'tests/**/*.test.ts',
      'source-kit/tests/**/*.test.{ts,tsx}',
      'playground/tests/**/*.test.ts',
      'sources/tests/**/*.test.ts',
    ],
  },
})
