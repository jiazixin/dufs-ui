import { describe, expect, it } from 'vitest'
import { getBaseName, getFileName } from './url'

describe('url helpers', () => {
  it('decodes valid URL segments and falls back safely for malformed percent signs', () => {
    expect(getBaseName('https://example.com/drive/%E8%B5%84%E6%96%99%20100%25/')).toBe('资料 100%')
    expect(getBaseName('/drive/资料 100%/')).toBe('资料 100%')
    expect(getBaseName('/')).toBe('/')
  })

  it('extracts file or folder names from already-decoded paths without double-decoding', () => {
    expect(getFileName('/drive/资料 100%/')).toBe('资料 100%')
    expect(getFileName('/drive/a%20b/')).toBe('a%20b')
  })
})
