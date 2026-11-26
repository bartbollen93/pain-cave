import type { Workout } from '../workout/types'
import { getDb } from './db'

export async function saveWorkout(w: Workout): Promise<void> {
  await (await getDb()).put('workouts', w)
}
export async function listWorkouts(): Promise<Workout[]> {
  return (await getDb()).getAll('workouts')
}
export async function deleteWorkout(id: string): Promise<void> {
  await (await getDb()).delete('workouts', id)
}
