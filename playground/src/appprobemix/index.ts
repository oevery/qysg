import { contentImage, createBook, createChapter, defineSource, find } from '@oevery/qysg-source-kit'
import { cards } from './cards.ts'

const origin = 'https://appprobemix.invalid'
const root = `${origin}/v1`
const images = cards.map(card => contentImage(`data:image/png;base64,${card}`))
const samples = [
  {
    id: 'A',
    name: '纯文字小说',
    type: '0',
    titles: ['车站', '归途'],
    intro: '两章纯文字。请在读完漫画后回来检查排版。',
  },
  {
    id: 'B',
    name: '图文小说',
    type: '0',
    titles: ['站台'],
    intro: '两段文字之间应有一张青色 1 号图。',
  },
  {
    id: 'C',
    name: '离线漫画',
    type: '2',
    titles: ['第一话'],
    intro: '连续三张内嵌 PNG，顺序为青 1、橙 2、紫 3。',
  },
  {
    id: 'D',
    name: '请求头漫画',
    type: '2',
    titles: ['第一话 · 正序', '第二话 · 倒序'],
    intro: '需本机启动 5173 端口的工作台。第一话 123，第二话 321。图片服务校验 Referer。',
  },
].map(({ id, name, type, titles, intro }) => {
  const bookUrl = `${root}/${id}`
  const book = createBook({
    name: `混合探测 ${id} · ${name}`,
    author: '本地样书',
    bookUrl,
    tocUrl: bookUrl,
    type,
    kind: type === '2'
      ? '漫画'
      : '小说',
    intro,
    latestChapterTitle: titles[titles.length - 1],
  })
  const chapters = titles.map((title, index) =>
    createChapter({ name: title, chapterId: `${bookUrl}/${index + 1}` }, index))
  return { book, chapters }
})
const books = samples.map(sample => sample.book)

const bookTypes = { novel: '0', audio: '1', comic: '2' }

export default defineSource({
  id: 'appprobemix',
  name: '轻悦混合探测 V1',
  url: origin,
  group: '本地探测',
  author: 'Local',
  cookieJar: false,
  enabledFind: true,
  operations: {
    async getDiscoveryEntries() {
      return find.group('混合样书', [
        find.list('小说与漫画 · A–D', `${root}/list`),
      ])
    },
    async browse(_ctx, { page }) {
      return page === 1
        ? books
        : []
    },
    async search(ctx, { keyword, page }) {
      if (page !== 1)
        return []
      const type = await ctx.getSearchType()
      return books.filter(book => (type === 'all' || bookTypes[type] === book.type)
        && book.name.toLowerCase().includes(keyword.trim().toLowerCase()))
    },
    async getBook(ctx, { bookUrl }) {
      const book = books.find(item => item.bookUrl === bookUrl)
      ctx.require(book, 'sample.book')
      return book!
    },
    async getChapters(ctx, { tocUrl }) {
      const sample = samples.find(item => item.book.tocUrl === tocUrl)
      ctx.require(sample, 'sample.toc')
      return sample!.chapters
    },
    async getContent(ctx, { chapterId }) {
      switch (chapterId) {
        case `${root}/A/1`: return 'A1 · 车站\r\n清晨六点，第一班列车驶入站台。\r\n下一章是归途。'
        case `${root}/A/2`: return 'A2 · 归途\r\n天黑以前，列车又回到了起点。'
        case `${root}/B/1`: return ['B1 · 图前，列车停在一号站台。', images[0], 'B1 · 图后，车门开了。'].join('\r\n')
        case `${root}/C/1`: return images.join('')
        case `${root}/D/1`:
        case `${root}/D/2`: {
          const order = chapterId.endsWith('/1')
            ? [1, 2, 3]
            : [3, 2, 1]
          return order.map(page => contentImage({
            url: `http://127.0.0.1:5173/mix/${chapterId.slice(root.length + 1)}/${page}.png`,
            headers: { Referer: `${origin}/` },
          })).join('')
        }
        default:
          ctx.require(false, 'sample.chapter')
          return ''
      }
    },
  },
})
