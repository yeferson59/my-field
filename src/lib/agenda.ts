import type { TaskSummary } from '../db/repository.ts'
import { parseISODate, toISODate } from './format.ts'

export const NOTICE_HOUR = 6
/** iPhone keeps at most 64 notifications per app. Leave some margin. */
const MAX_NOTICES = 60

export type Notice = { when: Date, body: string }

/** One notification per day with everything that is due, instead of one per task. */
export function dailyNotices(tasks: TaskSummary[], now: Date): Notice[] {
  const days = new Map<string, TaskSummary[]>()
  for (const task of tasks) {
    if (task.date < toISODate(now)) continue
    days.set(task.date, [...(days.get(task.date) ?? []), task])
  }
  return [...days.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, dayTasks]) => {
      const when = parseISODate(date)
      when.setHours(NOTICE_HOUR)
      const [first, ...rest] = dayTasks
      const more =
        rest.length === 0
          ? ''
          : rest.length === 1
            ? ' y 1 tarea más'
            : ` y ${rest.length} tareas más`
      return { when, body: `${first.title} · ${first.crop}, ${first.plot_name}${more}` }
    })
    .filter((a) => a.when > now)
    .slice(0, MAX_NOTICES)
}
