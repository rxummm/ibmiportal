import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { createI18n } from 'vue-i18n'
import TimeText from '../TimeText.vue'

const i18n = createI18n({ legacy: false, locale: 'en-US', messages: { 'en-US': {} } })

function mountTime(value) {
  return mount(TimeText, { props: { value }, global: { plugins: [i18n] } })
}

describe('TimeText', () => {
  it('shows a placeholder for an empty value', () => {
    expect(mountTime('').text()).toBe('-')
  })

  it('formats a date-only value in local time', () => {
    expect(mountTime('2024-03-05').text()).toBe('Mar 5, 2024')
  })

  it('formats a date-time value with the time part', () => {
    const text = mountTime('2024-03-05T10:20:00').text()
    expect(text).toContain('Mar 5, 2024')
    expect(text).not.toBe('Mar 5, 2024')
  })

  it('keeps an unparsable value as-is', () => {
    expect(mountTime('not-a-date').text()).toBe('not-a-date')
  })
})
