import { HALL_LIST } from "./hall-list";
import { HALL_VIEWS } from "./venue-catalog";
import type { AdSpot } from "./types";

type Vec3 = [number, number, number];

/**
 * The venue's real halls, exported from Blender (see scripts/blender/optimize.py).
 * Coordinates are metres in the GLB's local space: origin = hall centre at floor level,
 * +Y up. (Blender X → three X, Blender Y → three −Z.)
 */
export interface HallConfig {
  id: string;
  name: string;
  subtitle: string;
  /** Draco-compressed GLB in /public */
  model: string;
  /** Footprint size in metres [x, height, z] */
  size: Vec3;
  /** Explore mode: where the orbit camera starts */
  explore: { camera: Vec3; target: Vec3 };
  /** Walk mode start: [x, z, yaw] (yaw 0 looks toward −Z) */
  walkStart: Vec3;
  /** Real position on the site, relative to Hall 1 (from the master SketchUp model) */
  offset: Vec3;
}

export const HALLS: HallConfig[] = HALL_LIST;

export function hallById(id: string): HallConfig | undefined {
  return HALLS.find((h) => h.id === id);
}

/** The id of the combined view with all halls at their real positions. */
export const VENUE_ID = "venue";

/** What the 3D scene shows: one hall at the origin, or every hall placed on the site. */
export interface Stage {
  id: string;
  name: string;
  halls: { config: HallConfig; position: Vec3 }[];
  explore: { camera: Vec3; target: Vec3 };
  walkStart: Vec3;
  size: Vec3;
  /** Draw an outdoor ground between the halls */
  ground: { centre: Vec3; size: [number, number] } | null;
  /** Added to everything placed in site coordinates (models, spots, views): 0 = whole site, −offset = one hall centred */
  shift: Vec3;
}

/**
 * Real venue models (Venue Hive, absolute site coordinates) + the parts only the Blender files have,
 * + the ad spots: every ad panel of the venue team's latest Blender files, split the way those files
 * split them, one mesh per spot (scripts/blender/spot_panels.py). The spot layer sits 1.5 cm in front
 * of the hall model's own faces, which are shown plain.
 */
export const VENUE_MODELS: Record<string, { model: string; supplement: string; spots: string; details?: string }> = {
  // details: parts Venue Hive draws wrong (its closed boxes where the loading gates are), from the
  // venue files (scripts/blender/details.py); the hall model's own version inside them is removed
  hall1: { model: "/venue/hall1.glb", supplement: "/venue/hall1-supplement.glb", spots: "/venue/hall1-spots.glb", details: "/venue/hall1-details.glb" },
  hall2: { model: "/venue/hall2.glb", supplement: "/venue/hall2-supplement.glb", spots: "/venue/hall2-spots.glb" },
  hall3: { model: "/venue/hall3.glb", supplement: "/venue/hall3-supplement.glb", spots: "/venue/hall3-spots.glb" },
};
export const ENV_MODEL = "/venue/env.glb";
/** Roads and hard ground around the venue from the venue team's master site model (scripts/blender/roads.py). */
export const ROADS_MODEL = "/venue/roads.glb";

/** Floor-plan models and settings behind Venue Hive's hall map (angle turns the hall's long axis across the map). */
export const HALL_MAPS: Record<string, { url: string; angleDeg: number; hidden: string[] }> = {
  hall1: { url: "/venue/map-hall1.glb", angleDeg: 20.44, hidden: ["indoor left_enterance_Poster_6"] },
  hall2: { url: "/venue/map-hall2.glb", angleDeg: 65.1, hidden: [] },
  hall3: { url: "/venue/map-hall3.glb", angleDeg: -69.53, hidden: [] },
};

/** A point in site coordinates, as placed on this stage. */
export const onStage = (p: Vec3, stage: Stage): Vec3 => add(p, stage.shift);

const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];

function campusStage(): Stage {
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity, h = 0;
  for (const hall of HALLS) {
    const [w, hh, d] = hall.size;
    const [ox, , oz] = hall.offset;
    x0 = Math.min(x0, ox - w / 2);
    x1 = Math.max(x1, ox + w / 2);
    z0 = Math.min(z0, oz - d / 2);
    z1 = Math.max(z1, oz + d / 2);
    h = Math.max(h, hh);
  }
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  const span = Math.max(x1 - x0, z1 - z0);
  const hall1 = HALLS[0];
  return {
    id: VENUE_ID,
    name: "All halls",
    halls: HALLS.map((config) => ({ config, position: config.offset })),
    // look at the campus from the south-east, high enough to see every roofline
    explore: { camera: [cx + span * 0.22, span * 0.46, cz + span * 0.46], target: [cx, 0, cz] },
    // start the walk in Hall 1 (its own coordinates + its site offset)
    walkStart: hall1 ? [hall1.walkStart[0] + hall1.offset[0], hall1.walkStart[1] + hall1.offset[2], hall1.walkStart[2]] : [0, 0, 0],
    size: [x1 - x0, h, z1 - z0],
    ground: null,
    shift: [0, 0, 0],
  };
}

/** Stage for a tab id: the combined venue, or a single hall on its own. */
export function stageFor(id: string): Stage | null {
  if (id === VENUE_ID) return HALLS.length ? campusStage() : null;
  const hall = hallById(id);
  if (!hall) return null;
  const shift: Vec3 = [-hall.offset[0], -hall.offset[1], -hall.offset[2]];
  // the venue team's own opening view for this hall, when there is one
  const start = HALL_VIEWS[hall.id]?.start;
  return {
    id: hall.id,
    name: hall.name,
    halls: [{ config: hall, position: [0, 0, 0] }],
    explore: start ? { camera: add(start.position, shift), target: add(start.target, shift) } : hall.explore,
    walkStart: hall.walkStart,
    size: hall.size,
    ground: null,
    shift,
  };
}

/** A spot moved to where it sits in the combined venue (its hall's site offset applied). */
export function spotOnSite(spot: AdSpot): AdSpot {
  const hall = hallById(spot.hallId);
  return hall ? { ...spot, position: add(spot.position, hall.offset) } : spot;
}
