type Vec3 = [number, number, number];

export interface CameraView {
  position: Vec3;
  target: Vec3;
}

/** One sellable ad space from the venue inventory (Venue Hive data). */
export interface VenueSpot {
  id: string;
  hallId: string;
  /** Display name, e.g. "Left Entrance Poster 01" or a signage code like "H3A-IN-ARF-HB-01" */
  name: string;
  /** Mesh names in the 3D models that make up this spot (2 for a double-sided screen) */
  surfaces: string[];
  environment: "indoor" | "outdoor";
  format: "branding" | "digital";
  kind: string;
  doubleSided: boolean;
  zone: string | null;
  signageType: string | null;
  material: string | null;
  orientation: string | null;
  width: number | null;
  height: number | null;
  sqm: number | null;
  price: number;
  operationsFee: number | null;
  status: "available" | "booked";
  /** Spot centre, Sela site coordinates */
  position: Vec3;
  /** Hand-set camera view for this spot, if the venue team defined one */
  anchor: CameraView | null;
  sortOrder: number;
}

export interface HallViews {
  start: CameraView;
  indoor: CameraView;
  outdoor: CameraView;
  zones: Record<string, { indoor?: CameraView; outdoor?: CameraView }>;
}

export const ZONE_LABELS: Record<string, string> = {
  left_wing: "Left wing",
  center: "Center",
  right_wing: "Right wing",
  left: "Left",
  center_screens: "Center screens",
  concourse: "Concourse",
  right_entrance: "Right entrance",
  vip: "VIP",
  main_entrance: "Main entrance",
  entrance_2: "Entrance 2",
  entrance_3: "Entrance 3",
  front_pillars: "Front pillars",
  back_pillars: "Back pillars",
  left_pillars: "Left pillars",
  right_pillars: "Right pillars",
};

export const zoneLabel = (z: string) => ZONE_LABELS[z] ?? z.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
