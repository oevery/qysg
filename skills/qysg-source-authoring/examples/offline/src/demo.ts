import { defineSource, readContent } from '@oevery/qysg-source-kit'

export default defineSource({
  id: 'demo',
  name: '示例',
  url: 'https://example.invalid',
  enabledFind: false,
  operations: {
    async getContent(ctx, { chapterId }) {
      const page = await ctx.fetchPage(chapterId)
      return readContent(ctx, page, 'article')
    },
  },
})
