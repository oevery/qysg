/** 书源作者入口；内部实现直接依赖各职责文件，不回引此入口。 */
export { decodeBase64Utf8, encodeText, percentEncode, percentEncodeGBK } from './encoding'
export { EncodingError, SourceError } from './errors'
export { q, sanitizeHtml } from './html'
export { bookList, createBook, findGroup } from './parsing/books'
export { chapterPages, extractChapters } from './parsing/chapters'
export { contentIsFailure, extractContent, readContent } from './parsing/content'
export { defineSource } from './source-definition'
export { replacePlaceholders, resolvePagination, resolveUrl } from './url'
