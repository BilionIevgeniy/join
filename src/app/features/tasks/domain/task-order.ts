import { Task } from './task.model';

/**
 * The order of the cards in a column: oldest first, a new task at the bottom. The board loads
 * in pages by id, which is a random order for UUIDs; the id breaks a tie. Feature 14 replaces
 * this with a position the user sets (context/features/plan/14.drag-drop-ordering-and-a11y.md).
 */
export function byCreation(a: Task, b: Task): number {
  return a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id);
}
