export type AdTypeId = "led" | "banner" | "poster" | "hanging" | "floor" | "column";

export type Placement = "wall" | "stand" | "hanging" | "floor";

export interface AdType {
  id: AdTypeId;
  name: string;
  description: string;
  /** Price in SAR per day */
  pricePerDay: number;
  /** Accent color used to highlight spots of this type */
  color: string;
}

export interface AdSpot {
  /** Unique id, e.g. H1_LED_01 */
  id: string;
  /** Which hall the spot is in (see src/lib/halls.ts) */
  hallId: string;
  typeId: AdTypeId;
  label: string;
  zone: string;
  placement: Placement;
  /** Size in meters */
  width: number;
  height: number;
  position: [number, number, number];
  rotationY: number;
  footfall: "Very high" | "High" | "Medium";
  status: "available" | "booked";
}

export type BookingStatus = "pending" | "approved" | "rejected";

export interface Booking {
  id: string;
  spotId: string;
  name: string;
  company: string;
  email: string;
  phone: string;
  startDate: string;
  endDate: string;
  notes: string;
  days: number;
  total: number;
  status: BookingStatus;
  createdAt: string;
}

export interface BookingInput {
  spotId: string;
  name: string;
  company: string;
  email: string;
  phone: string;
  startDate: string;
  endDate: string;
  notes: string;
}
