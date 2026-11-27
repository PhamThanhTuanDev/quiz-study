export interface RichTextPart {
  kind: 'text' | 'code' | 'bold'
  text: string
}

/** Tách `code` và **đậm**; dấu ` hay ** đứng lẻ (không có cặp) giữ nguyên là chữ. */
export function splitRichText(text: string): RichTextPart[] {
  const parts: RichTextPart[] = []
  const pattern = /`([^`]+)`|\*\*([^*]+)\*\*/g
  let last = 0
  for (const match of text.matchAll(pattern)) {
    if (match.index > last) parts.push({ kind: 'text', text: text.slice(last, match.index) })
    parts.push(match[1] !== undefined ? { kind: 'code', text: match[1] } : { kind: 'bold', text: match[2] })
    last = match.index + match[0].length
  }
  if (last < text.length) parts.push({ kind: 'text', text: text.slice(last) })
  return parts
}
