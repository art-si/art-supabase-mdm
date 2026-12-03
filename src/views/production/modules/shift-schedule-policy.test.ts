import assert from 'node:assert/strict'
import test from 'node:test'
import {
  ALL_SHIFT_WEEKDAYS,
  createShiftScheduleDateLookup,
  getShiftScheduleCalendarRange,
  shiftScheduleParticipationText
} from './shift-schedule-policy'

const baseSchedule = {
  startDate: '2026-10-01',
  endDate: '2026-10-31',
  weekdays: [1, 2, 3, 4, 5],
  includeStatutoryHolidays: false
}
const calendarRange = getShiftScheduleCalendarRange('2026-10')

test('未勾选的周末不参与排班', () => {
  const lookup = createShiftScheduleDateLookup([baseSchedule], calendarRange, new Set())
  assert.deepEqual(lookup('2026-10-09'), [baseSchedule])
  assert.deepEqual(lookup('2026-10-10'), [])
  assert.deepEqual(lookup('2026-10-11'), [])
})

test('法定假日开关在星期规则之后生效', () => {
  const holidayDates = new Set(['2026-10-09'])
  const holidaySchedule = { ...baseSchedule, includeStatutoryHolidays: true }
  const lookup = createShiftScheduleDateLookup(
    [baseSchedule, holidaySchedule],
    calendarRange,
    holidayDates
  )
  assert.deepEqual(lookup('2026-10-09'), [holidaySchedule])
})

test('旧记录缺少参与字段时保持原有全周且节假日排班行为', () => {
  const legacySchedule = {
    startDate: '2026-10-01',
    endDate: null,
    weekdays: undefined,
    includeStatutoryHolidays: undefined
  }
  assert.deepEqual(ALL_SHIFT_WEEKDAYS, [1, 2, 3, 4, 5, 6, 0])
  const lookup = createShiftScheduleDateLookup(
    [legacySchedule],
    calendarRange,
    new Set(['2026-10-11'])
  )
  assert.deepEqual(lookup('2026-10-11'), [legacySchedule])
  assert.equal(
    shiftScheduleParticipationText({ weekdays: undefined, includeStatutoryHolidays: undefined }),
    '周一、周二、周三、周四、周五、周六、周日 · 法定假日排班'
  )
})

test('跨月日期保留同日顺序和闭区间边界', () => {
  const range = getShiftScheduleCalendarRange('2027-01')
  assert.deepEqual(range, { startDate: '2026-12-25', endDate: '2027-02-07' })
  const spanning = { startDate: '2026-12-23', endDate: '2027-02-03' }
  const lastDay = { startDate: '2027-02-03', endDate: '2027-02-03' }
  const ongoing = { startDate: '2027-02-03', endDate: null }
  const lookup = createShiftScheduleDateLookup([ongoing, spanning, lastDay], range, new Set())
  assert.deepEqual(lookup('2026-12-24'), [])
  assert.deepEqual(lookup('2026-12-25'), [spanning])
  assert.deepEqual(lookup('2027-02-03'), [ongoing, spanning, lastDay])
  assert.deepEqual(lookup('2027-02-04'), [ongoing])
  assert.deepEqual(lookup('2027-02-07'), [ongoing])
  assert.deepEqual(lookup('2027-02-08'), [])
})
