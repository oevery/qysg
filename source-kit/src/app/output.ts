import type { Book, ImageReference } from '../types/models.ts'

function formatImageSource({ url, headers, js, imageDecode }: ImageReference): string {
  if (!url || /["<>\r\n\t]/.test(url) || url.includes(',{'))
    throw new TypeError('image.url')
  if (headers === undefined && js === undefined && imageDecode === undefined)
    return url
  if (url.includes(',') && !/^data:image\/[\w.+-]+;base64,[a-z\d+/]+=*$/i.test(url))
    throw new TypeError('image.url')

  // App 解析原始正文标记，保留 JSON 双引号，仅转义可能截断标签的字符。
  const options = JSON.stringify({ headers, js, imageDecode }).replace(/</g, '\\u003c').replace(/>/g, '\\u003e')
  return `${url},${options}`
}

/**
 * 生成 App 正文图片标记。点击脚本仅使用可信代码，换行由正文决定。
 * 支持 Base64 图片携带选项。普通 URL 携带选项时请将逗号编码为 %2C。
 */
export function contentImage(image: string | ImageReference): string {
  const src = formatImageSource(typeof image === 'string'
    ? { url: image }
    : image)
  return `<img src="${src}" />`
}

export function serializeBook(book: Book) {
  const { coverUrl, intro } = book
  return {
    ...book,
    coverUrl: coverUrl && typeof coverUrl === 'object'
      ? formatImageSource(coverUrl)
      : coverUrl,
    intro: intro && typeof intro === 'object'
      ? `@html: ${intro.html}`
      : intro,
  }
}
