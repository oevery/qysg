import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    environment: 'happy-dom',
    include: ['tests/**/*.test.ts', 'source-kit/tests/**/*.test.ts', 'sources/tests/**/*.test.ts'],
  },
})
