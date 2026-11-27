import { describe, expect, it } from 'vitest'
import { filterEntries, foldText, type FlatEntry } from '../services/referenceSearch'
import { splitRichText } from './richText'

describe('splitRichText', () => {
  it('splits `code` and **bold**, leaving unpaired markers as text', () => {
    expect(splitRichText('Dùng `nmap -sV` để **dò phiên bản**, giá 5 * 3 và `lẻ')).toEqual([
      { kind: 'text', text: 'Dùng ' },
      { kind: 'code', text: 'nmap -sV' },
      { kind: 'text', text: ' để ' },
      { kind: 'bold', text: 'dò phiên bản' },
      { kind: 'text', text: ', giá 5 * 3 và `lẻ' },
    ])
  })
})

describe('reference search', () => {
  const entry = (group: string, term: string, description: string): FlatEntry => ({
    group,
    term,
    description,
    example: null,
    key: `${group}\u0000${term}`,
  })
  const entries = [
    entry('Mật khẩu', 'john', 'Bẻ khoá mật khẩu từ file hash'),
    entry('Quét mạng', 'nmap -sV', 'Dò phiên bản dịch vụ'),
    entry('Quét mạng', 'nmap -O', 'Đoán hệ điều hành'),
  ]

  it('matches without Vietnamese accents, every word, in any field', () => {
    expect(foldText('Đoán Hệ Điều Hành')).toBe('doan he dieu hanh')
    expect(filterEntries(entries, 'mat khau', null).map((e) => e.term)).toEqual(['john'])
    expect(filterEntries(entries, 'nmap dich vu', null).map((e) => e.term)).toEqual(['nmap -sV'])
    expect(filterEntries(entries, '', 'Quét mạng')).toHaveLength(2)
    expect(filterEntries(entries, 'john', 'Quét mạng')).toEqual([])
  })
})
