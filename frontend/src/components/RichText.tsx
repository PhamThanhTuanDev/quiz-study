import { Fragment } from 'react'
import { splitRichText } from './richText'

/**
 * Văn bản có định dạng tối giản của phần lý thuyết / bảng tra cứu (D-059): `code` và **đậm**. Tự tách thành phần
 * tử React (không dùng HTML từ dữ liệu), nên nội dung import không chèn được mã vào trang.
 */
export default function RichText({ text }: { text: string }) {
  return (
    <>
      {splitRichText(text).map((part, index) => {
        if (part.kind === 'code') {
          return (
            <code key={index} className="rounded bg-canvas px-1.5 py-0.5 font-mono text-[0.9em] break-words text-primary">
              {part.text}
            </code>
          )
        }
        if (part.kind === 'bold') {
          return (
            <strong key={index} className="font-semibold">
              {part.text}
            </strong>
          )
        }
        return <Fragment key={index}>{part.text}</Fragment>
      })}
    </>
  )
}
