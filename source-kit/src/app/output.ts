import type { Book, ImageReference } from '../types/models.ts'

function imageOptionString(value: string) {
  if (/['"\\,<>\r\n\t]/.test(value))
    throw new TypeError('image.options')
  return `'${value}'`
}

function formatImageSource({ url, headers, js, imageDecode }: ImageReference): string {
  const options: string[] = []
  if (headers !== undefined) {
    const entries = Object.entries(headers).map(([name, value]) => `${imageOptionString(name)}:${imageOptionString(value)}`)
    options.push(`'headers':{${entries.join(',')}}`)
  }
  if (js !== undefined)
    options.push(`'js':${imageOptionString(js)}`)
  if (imageDecode !== undefined)
    options.push(`'imageDecode':${imageDecode}`)
  if (!url || /["<>\r\n\t]/.test(url) || (options.length > 0 && url.includes(',')))
    throw new TypeError('image.url')
  return options.length ? `${url},{${options.join(',')}}` : url
}

/**
 * 生成 App 正文图片标签。由调用者决定图片与正文之间是否换行。
 *
 * 图片选项使用 App 文档中的单引号格式。选项字符串含引号、反斜杠、
 * 逗号、尖括号、制表符或换行时抛错。普通 URL 若需携带选项，应先对字面逗号做百分号编码。
 */
export function contentImage(image: string | ImageReference): string {
  const src = formatImageSource(typeof image === 'string' ? { url: image } : image)
  return `<img src="${src}" />`
}

export function serializeBook(book: Book) {
  const { coverUrl, intro } = book
  return {
    ...book,
    coverUrl: coverUrl && typeof coverUrl === 'object' ? formatImageSource(coverUrl) : coverUrl,
    intro: intro && typeof intro === 'object' ? `@html: ${intro.html}` : intro,
  }
}
