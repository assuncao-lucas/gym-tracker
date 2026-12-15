import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { repo } from '../data/instance'
import type { Routine } from '../domain/types'
import { routinesForDay, startOfDay } from '../domain/weekdays'

/** A line of today's card: a planned routine (done or not), or a workout done today outside the plan. */
export interface TodayRow {
  key: string
  name: string
  /** The planned routine (absent for a workout done outside the plan). */
  routine?: Routine
  /** The workout that did it, when done. */
  done?: { workoutId: string; startedAt: number }
}

export interface TodayPlan {
  /** Today's planned routines in plan order, done or not, then the other workouts finished today. */
  rows: TodayRow[]
  /** How many routines today's plan has, and how many of them are done. */
  planned: number
  plannedDone: number
  /** How many workouts were finished today, planned or not. */
  done: number
  /** The planned routines not done yet. */
  pending: Routine[]
  dayStart: number
}

/**
 * Today against the weekly plan: each planned routine, ticked off once a workout finished today
 * included it, and the workouts finished today that were not planned.
 */
export function useTodayPlan(routines: readonly Routine[], names: (routineIds: readonly string[]) => string): TodayPlan {
  const [dayStart] = useState(() => startOfDay(Date.now()))
  const finished = useLiveQuery(() => repo.finishedSince(dayStart), [dayStart], [])
  const planned = routinesForDay(routines, dayStart)
  const plannedIds = new Set(planned.map((r) => r.id))
  const plannedRows: TodayRow[] = planned.map((r) => {
    const by = finished.find((f) => f.routineIds.includes(r.id))
    return { key: r.id, name: r.name, routine: r, done: by && { workoutId: by.workout.id, startedAt: by.workout.startedAt } }
  })
  const extras: TodayRow[] = finished
    .filter((f) => !f.routineIds.some((id) => plannedIds.has(id)))
    .map((f) => ({ key: f.workout.id, name: names(f.routineIds), done: { workoutId: f.workout.id, startedAt: f.workout.startedAt } }))
  return {
    rows: [...plannedRows, ...extras],
    planned: plannedRows.length,
    plannedDone: plannedRows.filter((r) => r.done).length,
    done: finished.length,
    pending: plannedRows.filter((r) => !r.done).map((r) => r.routine!),
    dayStart,
  }
}
