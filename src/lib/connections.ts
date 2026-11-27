import { hallById } from "./halls";
import { HALL_VIEWS } from "./venue-catalog";

type Vec3 = [number, number, number];

/**
 * Doorways that connect the halls in the combined venue (site coordinates, Hall 1 = origin).
 * The halls are sealed in the design model (doors drawn closed), so visitors move between
 * them through these portals. Door points come from a walkability analysis of the three models
 * (scripts/blender/walkable.py): where each pair of halls comes closest with a clear way between.
 */
export interface Portal {
  id: string;
  /** hall the doorway is in */
  hall: string;
  /** destination hall */
  to: string;
  /** doorway position (floor level) */
  position: Vec3;
  /** where the visitor arrives in the destination hall: [x, z] */
  arrival: [number, number];
  /** face this point on arrival (otherwise: the longest clear view down the hall) */
  faceToward?: [number, number];
}

/** Hall 3 has no sealed door (it opens to the courtyard): arrive at its walk start. */
function hallStart(id: string): [number, number] {
  const h = hallById(id);
  return h ? [h.walkStart[0] + h.offset[0], h.walkStart[1] + h.offset[2]] : [0, 0];
}

const H1_EAST: Vec3 = [174.63, 0.74, -32.73]; // Hall 1, east end — shares a wall with Hall 2
const H2_WEST: Vec3 = [182.63, 0.97, -28.73]; // Hall 2, just through that wall
const H1_WEST: Vec3 = [-99.37, 0.75, -142.73]; // Hall 1, west wing north end (faces Hall 3)
const H2_NORTH: Vec3 = [58.63, 1.77, -396.73]; // Hall 2, north end (faces Hall 3)

function nearStart(hall: string, toward: Vec3, floorY: number): Vec3 {
  // a doorway 7 m from the hall's start point, on the side facing the destination
  const [sx, sz] = hallStart(hall);
  const dx = toward[0] - sx, dz = toward[2] - sz;
  const len = Math.hypot(dx, dz) || 1;
  return [sx + (dx / len) * 7, floorY, sz + (dz / len) * 7];
}

/** Arrive at the hall's walk start, facing what the venue team's own "indoor" camera looks at. */
function indoorArrival(hall: string): { arrival: [number, number]; faceToward: [number, number] } {
  const [tx, , tz] = HALL_VIEWS[hall].indoor.target;
  return { arrival: hallStart(hall), faceToward: [tx, tz] };
}

export const PORTALS: Portal[] = [
  // arrive facing Hall 2's lobby (its longest view from here is an open-air court)
  { id: "P_H1_H2", hall: "hall1", to: "hall2", position: H1_EAST, arrival: [H2_WEST[0], H2_WEST[2]], faceToward: [227.6, -58.0] },
  { id: "P_H2_H1", hall: "hall2", to: "hall1", position: H2_WEST, arrival: [H1_EAST[0], H1_EAST[2]] },
  { id: "P_H1_H3", hall: "hall1", to: "hall3", position: H1_WEST, arrival: hallStart("hall3") },
  { id: "P_H3_H1", hall: "hall3", to: "hall1", position: nearStart("hall3", H1_WEST, 0.57), arrival: [H1_WEST[0], H1_WEST[2]] },
  // Hall 2 ↔ Hall 3 across the courtyard; Hall 2's north end is a semi-open court, so use its main concourse
  { id: "P_H2_H3", hall: "hall2", to: "hall3", position: nearStart("hall2", H2_NORTH, 3.09 - 1.8), arrival: hallStart("hall3") },
  { id: "P_H3_H2", hall: "hall3", to: "hall2", position: nearStart("hall3", H2_NORTH, 0.57), ...indoorArrival("hall2") },
];

/** Centre of a hall on the site. */
export function hallCentre(id: string): [number, number] {
  const h = hallById(id);
  return h ? [h.offset[0] + h.explore.target[0], h.offset[2] + h.explore.target[2]] : [0, 0];
}

/** Yaw (walk-camera convention: 0 looks toward −Z) from a point toward a target. */
export function yawToward(from: [number, number], to: [number, number]): number {
  return Math.atan2(-(to[0] - from[0]), -(to[1] - from[1]));
}

export function portalById(id: string): Portal | undefined {
  return PORTALS.find((p) => p.id === id);
}
