import { createBook } from '@oevery/qysg-source-kit'

export const origin = 'https://ui-v4.invalid'
export const categories = ['幻想', '悬疑', '科幻', '历史', '都市', 'N次元']
const titles = [
  '云海来信',
  '山河有声',
  '第三座岛',
  '长安夜行',
  '夏日慢车',
  '星光旅社',
  '海上灯塔',
  '纸上迷宫',
  '候鸟的航线',
  '风起南城',
  '潮汐档案',
  '深空花园',
]
const authors = ['江远', '林静', '迟雨', '白露', '季野']
const summaries = [
  '小镇邮局每到雨季就会收到一批没有署名的信。新的投递员决定沿着旧地图，找到最后一位收件人。',
  '一卷被遗忘的录音带，让两代人重新踏上同一条路。',
  '当夜空升起第二个月亮，所有钟表都停在了同一分钟。有人敲响了观测站的大门。',
  '旧街改造前的最后三十天，街坊决定把这里的故事编成一本书。',
]

export const books = Array.from({ length: 72 }, (_, index) => {
  const bookUrl = `${origin}/books/${index + 1}`
  const volume = Math.floor(index / titles.length)
  const kind = categories[(index + volume) % categories.length]
  const name = titles[index % titles.length] + (volume
    ? ` · ${['', '归途', '回声', '远方', '相逢', '终章'][volume]}`
    : '')
  return {
    ...createBook({
      bookUrl,
      tocUrl: bookUrl,
      kind,
      name,
      author: authors[index % authors.length],
      wordCount: String(150000 + (index * 132400) % 1600000),
      intro: summaries[index % summaries.length],
      latestChapterTitle: '第二章 重逢',
    }),
    status: Math.floor(index / 3) % 2
      ? '已完本'
      : '连载中',
  }
})

export async function trace(cache: { get: (key: string) => Promise<string | null>, set: (key: string, value: string) => Promise<unknown> }, side: string, message: string) {
  const key = `probe.log.${side}`
  const previous = await cache.get(key)
  const lines = previous && previous !== 'null'
    ? previous.split('\n')
    : []
  await cache.set(key, [...lines, `${new Date().toISOString().slice(11, 23)} ${side} ${message}`].slice(-48).join('\n'))
}
