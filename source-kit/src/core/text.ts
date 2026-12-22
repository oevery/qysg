/** 规范化纯文本换行，移除空行、行首尾空白、零宽空格和 BOM，保留组合表情。 */
export function cleanText(value?: string | null) {
  return (value ?? '').replace(/[\u200B\uFEFF]/gu, '').split(/\r\n?|\n/).map(line => line.trim()).filter(Boolean).join('\n')
}
