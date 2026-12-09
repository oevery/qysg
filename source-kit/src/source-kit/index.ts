/** 书源作者入口；内部实现直接依赖各职责文件，不回引此入口。 */
export { decodeBase64Utf8, encodeText, percentEncode, percentEncodeGBK } from './encoding.ts'
export { EncodingError, SourceError } from './errors.ts'
export { q, sanitizeHtml } from './html.ts'
export { bookList, createBook, createBookDetail, findGroup } from './parsing/books.ts'
export { chapterPages, createChapter, extractChapters } from './parsing/chapters.ts'
export { contentIsFailure, extractContent, readContent } from './parsing/content.ts'
export { defineSource } from './source-definition.ts'
export { replacePlaceholders, resolvePagination, resolveUrl } from './url.ts'
