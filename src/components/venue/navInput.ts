/**
 * Held-down state of the on-screen camera pad (Venue Hive's nav pad), read every frame by
 * the orbit and walk camera rigs. Values are -1, 0 or 1.
 */
export interface NavInput {
  /** +1 forward, -1 backward */
  forward: number;
  /** +1 right, -1 left */
  strafe: number;
  /** +1 turn right, -1 turn left */
  turn: number;
  /** +1 up, -1 down (explore mode only) */
  lift: number;
}

export const navInput: NavInput = { forward: 0, strafe: 0, turn: 0, lift: 0 };

export type NavAxis = keyof NavInput;

export function setNav(axis: NavAxis, value: number) {
  navInput[axis] = value;
}

export function clearNav() {
  navInput.forward = navInput.strafe = navInput.turn = navInput.lift = 0;
}
