import { describe, expect, it } from 'vitest'
import { assertLocalized, isLocalized, pick, LocalizedTextError } from './localized'

describe('isLocalized', () => {
  it('accepts both locales filled', () => {
    expect(isLocalized({ ar: 'قاعدة بيانات', en: 'Database' })).toBe(true)
  })

  it.each([
    ['a missing locale', { ar: 'قاعدة بيانات' }],
    ['an empty string', { ar: 'قاعدة بيانات', en: '' }],
    ['whitespace only', { ar: '   ', en: 'Database' }],
    ['a non-string value', { ar: 'قاعدة بيانات', en: 42 }],
    ['a plain string', 'Database'],
    ['null', null],
  ])('rejects %s', (_label, value) => {
    expect(isLocalized(value)).toBe(false)
  })
})

describe('assertLocalized', () => {
  it('trims and returns the value', () => {
    expect(assertLocalized({ ar: '  قاعدة بيانات  ', en: ' Database ' })).toEqual({
      ar: 'قاعدة بيانات',
      en: 'Database',
    })
  })

  it('throws when a locale is missing, naming the field', () => {
    expect(() => assertLocalized({ ar: 'قاعدة بيانات' }, 'service.summary')).toThrow(
      LocalizedTextError,
    )
    expect(() => assertLocalized({ ar: 'قاعدة بيانات' }, 'service.summary')).toThrow(
      /service\.summary/,
    )
  })
})

describe('pick', () => {
  const value = { ar: 'قاعدة بيانات', en: 'Database' }

  it('reads the requested locale', () => {
    expect(pick(value, 'ar')).toBe('قاعدة بيانات')
    expect(pick(value, 'en')).toBe('Database')
  })
})
