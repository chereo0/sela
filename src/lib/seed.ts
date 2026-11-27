import type { AdSpot, AdType } from "./types";

// Draft data. Prices are placeholders — edit them from /admin.
export const SEED_AD_TYPES: AdType[] = [
  {
    id: "led",
    name: "LED Screen",
    description: "Bright digital screens that play video and motion content in a loop.",
    pricePerDay: 2500,
    color: "#22d3ee",
  },
  {
    id: "banner",
    name: "Wall Banner",
    description: "Large printed banners mounted on the hall walls.",
    pricePerDay: 900,
    color: "#a78bfa",
  },
  {
    id: "poster",
    name: "Poster Stand",
    description: "Free-standing poster stands placed along the main walkways.",
    pricePerDay: 350,
    color: "#f472b6",
  },
  {
    id: "hanging",
    name: "Hanging Banner",
    description: "Double-sided banners hung from the ceiling, visible from the whole hall.",
    pricePerDay: 1400,
    color: "#fbbf24",
  },
  {
    id: "floor",
    name: "Floor Graphic",
    description: "Printed floor stickers at the entrance and high-traffic areas.",
    pricePerDay: 600,
    color: "#34d399",
  },
  {
    id: "column",
    name: "Column Wrap",
    description: "Branded wraps on the hall's structural columns, at eye level along the aisles.",
    pricePerDay: 500,
    color: "#60a5fa",
  },
];

const HALF_PI = Math.PI / 2;

/** Spots of the built-in demo hall (used by the trailer). */
export const DEMO_SPOTS: AdSpot[] = [
  { id: "AD_LED_01", hallId: "demo", typeId: "led", label: "Main Stage Screen", zone: "Main Stage", placement: "wall", width: 12, height: 5, position: [0, 4.6, -14.85], rotationY: 0, footfall: "Very high", status: "available" },
  { id: "AD_LED_02", hallId: "demo", typeId: "led", label: "West Wall Screen", zone: "West Hall", placement: "wall", width: 6, height: 3.4, position: [-19.85, 4, -5], rotationY: HALF_PI, footfall: "High", status: "available" },
  { id: "AD_LED_03", hallId: "demo", typeId: "led", label: "East Wall Screen", zone: "East Hall", placement: "wall", width: 6, height: 3.4, position: [19.85, 4, -5], rotationY: -HALF_PI, footfall: "High", status: "booked" },
  { id: "AD_BANNER_01", hallId: "demo", typeId: "banner", label: "West Banner", zone: "West Hall", placement: "wall", width: 5, height: 3, position: [-19.85, 3.4, 6], rotationY: HALF_PI, footfall: "Medium", status: "available" },
  { id: "AD_BANNER_02", hallId: "demo", typeId: "banner", label: "East Banner", zone: "East Hall", placement: "wall", width: 5, height: 3, position: [19.85, 3.4, 6], rotationY: -HALF_PI, footfall: "Medium", status: "available" },
  { id: "AD_BANNER_03", hallId: "demo", typeId: "banner", label: "Entrance Banner Left", zone: "Entrance", placement: "wall", width: 7, height: 3.2, position: [-10.5, 4, 14.85], rotationY: Math.PI, footfall: "Very high", status: "available" },
  { id: "AD_BANNER_04", hallId: "demo", typeId: "banner", label: "Entrance Banner Right", zone: "Entrance", placement: "wall", width: 7, height: 3.2, position: [10.5, 4, 14.85], rotationY: Math.PI, footfall: "Very high", status: "booked" },
  { id: "AD_POSTER_01", hallId: "demo", typeId: "poster", label: "Walkway Poster A", zone: "Central Walkway", placement: "stand", width: 1.2, height: 1.8, position: [-4.5, 0, 5], rotationY: 0.35, footfall: "High", status: "available" },
  { id: "AD_POSTER_02", hallId: "demo", typeId: "poster", label: "Walkway Poster B", zone: "Central Walkway", placement: "stand", width: 1.2, height: 1.8, position: [4.5, 0, 5], rotationY: -0.35, footfall: "High", status: "available" },
  { id: "AD_POSTER_03", hallId: "demo", typeId: "poster", label: "Stage Poster West", zone: "Main Stage", placement: "stand", width: 1.2, height: 1.8, position: [-8, 0, -9], rotationY: 0.5, footfall: "Medium", status: "available" },
  { id: "AD_POSTER_04", hallId: "demo", typeId: "poster", label: "Stage Poster East", zone: "Main Stage", placement: "stand", width: 1.2, height: 1.8, position: [8, 0, -9], rotationY: -0.5, footfall: "Medium", status: "booked" },
  { id: "AD_HANG_01", hallId: "demo", typeId: "hanging", label: "Hanging Banner West", zone: "Central Hall", placement: "hanging", width: 3, height: 4, position: [-7, 6.2, -2], rotationY: 0, footfall: "Very high", status: "available" },
  { id: "AD_HANG_02", hallId: "demo", typeId: "hanging", label: "Hanging Banner East", zone: "Central Hall", placement: "hanging", width: 3, height: 4, position: [7, 6.2, -2], rotationY: 0, footfall: "Very high", status: "available" },
  { id: "AD_FLOOR_01", hallId: "demo", typeId: "floor", label: "Entrance Floor Graphic", zone: "Entrance", placement: "floor", width: 4, height: 4, position: [0, 0.02, 10], rotationY: 0, footfall: "Very high", status: "available" },
];
