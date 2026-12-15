import type { Task } from './types'

/** Open tasks: late first, then tasks with no date, then by due date. */
export function groupTasks(tasks: Task[], now: string): { late: Task[]; noDate: Task[]; upcoming: Task[]; done: Task[] } {
  const open = tasks.filter((t) => !t.done)
  const byDue = (a: Task, b: Task) => (a.due_date ?? '').localeCompare(b.due_date ?? '') || (a.created_at ?? '').localeCompare(b.created_at ?? '')
  return {
    late: open.filter((t) => t.due_date && t.due_date < now).sort(byDue),
    noDate: open.filter((t) => !t.due_date).sort(byDue),
    upcoming: open.filter((t) => t.due_date && t.due_date >= now).sort(byDue),
    done: tasks.filter((t) => t.done).sort(byDue),
  }
}
