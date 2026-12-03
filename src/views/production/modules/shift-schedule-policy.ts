import dayjs from 'dayjs'
import type { ShiftScheduleRecord } from '@mdm/api'

export const SHIFT_WEEKDAY_OPTIONS = [
  { label: '周一', value: 1 },
  { label: '周二', value: 2 },
  { label: '周三', value: 3 },
  { label: '周四', value: 4 },
  { label: '周五', value: 5 },
  { label: '周六', value: 6 },
  { label: '周日', value: 0 }
] as const

export const ALL_SHIFT_WEEKDAYS = SHIFT_WEEKDAY_OPTIONS.map(({ value }) => value)

type ShiftScheduleParticipation = Pick<ShiftScheduleRecord, 'startDate' | 'endDate'> &
  Partial<Pick<ShiftScheduleRecord, 'weekdays' | 'includeStatutoryHolidays'>>

export function getShiftScheduleCalendarRange(monthKey: string) {
  const month = dayjs(monthKey)
  return {
    // Include the neighboring dates rendered by the calendar grid.
    startDate: month.startOf('month').subtract(7, 'day').format('YYYY-MM-DD'),
    endDate: month.endOf('month').add(7, 'day').format('YYYY-MM-DD')
  }
}

export function createShiftScheduleDateLookup<T extends ShiftScheduleParticipation>(
  schedules: readonly T[],
  { startDate, endDate }: ReturnType<typeof getShiftScheduleCalendarRange>,
  statutoryHolidayDates: ReadonlySet<string>
): (date: string) => readonly T[] {
  const empty: readonly T[] = []
  if (!schedules.length) return () => empty

  const schedulesByDate = new Map<string, readonly T[]>()
  const end = dayjs(endDate).valueOf()
  for (let day = dayjs(startDate); day.valueOf() <= end; day = day.add(1, 'day')) {
    const date = day.format('YYYY-MM-DD')
    const weekday = day.day()
    const isHoliday = statutoryHolidayDates.has(date)
    const rows = schedules.filter((schedule) => {
      if (date < schedule.startDate || (schedule.endDate && date > schedule.endDate)) return false
      if (isHoliday && schedule.includeStatutoryHolidays === false) return false
      const weekdays = schedule.weekdays?.length ? schedule.weekdays : ALL_SHIFT_WEEKDAYS
      return weekdays.includes(weekday)
    })
    if (rows.length) schedulesByDate.set(date, rows)
  }
  return (date) => schedulesByDate.get(date) ?? empty
}

export function shiftScheduleParticipationText(
  schedule: Partial<Pick<ShiftScheduleRecord, 'weekdays' | 'includeStatutoryHolidays'>>
): string {
  const weekdays = schedule.weekdays?.length ? schedule.weekdays : ALL_SHIFT_WEEKDAYS
  const labels = SHIFT_WEEKDAY_OPTIONS.filter(({ value }) => weekdays.includes(value)).map(
    ({ label }) => label
  )
  return `${labels.join('、')} · 法定假日${schedule.includeStatutoryHolidays === false ? '不排班' : '排班'}`
}
