export type BedState = "VACANT" | "RESERVED" | "OCCUPIED" | "MAINTENANCE";

/**
 * A bed's state is derived, never stored, so it cannot drift from the stays:
 * a live stay decides occupancy; otherwise an operational block decides.
 */
export function deriveBedState(
  block: "NONE" | "MAINTENANCE",
  liveStayStatus: "RESERVED" | "ACTIVE" | null | undefined,
): BedState {
  if (liveStayStatus === "ACTIVE") return "OCCUPIED";
  if (liveStayStatus === "RESERVED") return "RESERVED";
  if (block === "MAINTENANCE") return "MAINTENANCE";
  return "VACANT";
}

export interface OccupancySummary {
  physicalBeds: number;
  sellableBeds: number;
  occupied: number;
  reserved: number;
  vacant: number;
  maintenance: number;
  /** Occupied ÷ sellable, 0–100. */
  occupancyRate: number;
}

/** Physical capacity counts every bed; sellable capacity excludes beds under maintenance. */
export function summarizeOccupancy(states: readonly BedState[]): OccupancySummary {
  const count = (state: BedState) => states.filter((value) => value === state).length;
  const occupied = count("OCCUPIED");
  const reserved = count("RESERVED");
  const vacant = count("VACANT");
  const maintenance = count("MAINTENANCE");
  const sellableBeds = states.length - maintenance;
  return {
    physicalBeds: states.length,
    sellableBeds,
    occupied,
    reserved,
    vacant,
    maintenance,
    occupancyRate: sellableBeds === 0 ? 0 : Math.round((occupied / sellableBeds) * 1000) / 10,
  };
}
