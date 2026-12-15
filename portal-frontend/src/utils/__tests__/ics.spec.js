import { describe, expect, it } from 'vitest'
import { buildIcs, escapeIcsText, foldIcsLine, formatIcsDate, formatIcsDateTime } from '../ics'

describe('ics utils', () => {
  it('escapes special TEXT characters', () => {
    expect(escapeIcsText('a,b;c\\d\nline')).toBe('a\\,b\\;c\\\\d\\nline')
  })

  it('formats dates and UTC date-times', () => {
    expect(formatIcsDate('2026-03-05')).toBe('20260305')
    expect(formatIcsDateTime(new Date(Date.UTC(2026, 2, 5, 10, 20, 30)))).toBe(
      '20260305T102030Z',
    )
  })

  it('folds long lines at 75 characters with a leading space', () => {
    const folded = foldIcsLine('x'.repeat(80))
    const [first, second] = folded.split('\r\n')
    expect(first).toHaveLength(75)
    expect(second.startsWith(' ')).toBe(true)
    expect(second.slice(1)).toHaveLength(5)
  })

  it('builds a VCALENDAR with all-day events and a reminder alarm', () => {
    const ics = buildIcs(
      [
        {
          date: '2026-03-05',
          summary: 'Review, kickoff',
          category: 'Meeting',
          remindAt: '2026-03-05T09:30:00',
        },
      ],
      { now: new Date(Date.UTC(2026, 2, 1, 0, 0, 0)), calendarName: 'March' },
    )
    expect(ics).toContain('BEGIN:VCALENDAR')
    expect(ics).toContain('DTSTAMP:20260301T000000Z')
    expect(ics).toContain('DTSTART;VALUE=DATE:20260305')
    expect(ics).toContain('SUMMARY:Review\\, kickoff')
    expect(ics).toContain('CATEGORIES:Meeting')
    expect(ics).toContain('TRIGGER:-PT570M')
    expect(ics).toContain('END:VCALENDAR')
    expect(ics.endsWith('\r\n')).toBe(true)
  })

  it('skips events without a valid date', () => {
    const ics = buildIcs([{ date: '', summary: 'none' }, { date: '2026-03-05', summary: 'ok' }])
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(1)
  })
})
