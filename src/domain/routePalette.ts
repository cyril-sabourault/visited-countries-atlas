/**
 * Consistent editorial cartographic palette for trip stopover routes.
 * Chosen for strong contrast against both visited sage (#3B6E61) and muted
 * parchment (#E2DDD2) land, paired with a warm-white casing stroke on the map.
 */
export const ROUTE_PALETTE = [
  '#C85A32', // Terracotta Vermilion
  '#D4932A', // Warm Ochre Amber
  '#2D5D9B', // Cobalt Ink Blue
  '#8C3F6B', // Mulberry Plum
  '#C4455B', // Carmine Rose
  '#6B4E9B', // Indigo Iris
  '#1F7A8C', // Deep Cerulean
  '#9E6234', // Burnt Sienna
] as const;

export function getRouteColor(index: number): string {
  const safeIdx = ((index % ROUTE_PALETTE.length) + ROUTE_PALETTE.length) % ROUTE_PALETTE.length;
  return ROUTE_PALETTE[safeIdx];
}
