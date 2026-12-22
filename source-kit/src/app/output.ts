import type { Book } from '../types/models.ts'
import { formatImageSource } from '../core/image.ts'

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
