import type { Debt, TaskSummary } from '../db/repository.ts'
import { debtAction } from './accounts.ts'
import { parseISODate, toISODate } from './format.ts'

export const NOTICE_HOUR = 6
/** iPhone keeps at most 64 notifications per app. Leave some margin. */
const MAX_NOTICES = 60

export type Notice = { when: Date, title: string, body: string }

const more = (rest: number, one: string, many: string): string =>
  rest === 0 ? '' : rest === 1 ? ` y 1 ${one} más` : ` y ${rest} ${many} más`

/**
 * One notification per day with everything that is due, instead of one per task. Without amounts of
 * money: anyone can read the locked screen.
 */
export function dailyNotices(tasks: TaskSummary[], debts: Debt[], now: Date): Notice[] {
  const today = toISODate(now)
  const days = new Map<string, { tasks: TaskSummary[], debts: Debt[] }>()
  const dayOf = (date: string) => {
    const day = days.get(date) ?? { tasks: [], debts: [] }
    days.set(date, day)
    return day
  }
  for (const task of tasks) if (task.date >= today) dayOf(task.date).tasks.push(task)
  for (const debt of debts) {
    if (debt.due_on && debt.due_on >= today) dayOf(debt.due_on).debts.push(debt)
  }
  return [...days.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, day]) => {
      const when = parseISODate(date)
      when.setHours(NOTICE_HOUR)
      const [task, ...otherTasks] = day.tasks
      const [debt, ...otherDebts] = day.debts
      return {
        when,
        title: task ? 'Hoy toca en tu campo' : 'Cuentas para hoy',
        body: [
          task &&
            `${task.title} · ${task.crop}, ${task.plot_name}${more(otherTasks.length, 'tarea', 'tareas')}`,
          debt && `${debtAction(debt)}${more(otherDebts.length, 'cuenta', 'cuentas')}`,
        ]
          .filter(Boolean)
          .join('. '),
      }
    })
    .filter((notice) => notice.when > now)
    .slice(0, MAX_NOTICES)
}
