const SQRT3 = Math.sqrt(3);

export interface Point {
  x: number;
  y: number;
}

export interface Axial {
  q: number;
  r: number;
}

/**
 * Converts axial coordinates (q, r) to pixel coordinates (x, y)
 */
export function axialToPixel(q: number, r: number, size: number): Point {
  return {
    x: size * SQRT3 * (q + r / 2),
    y: size * (3 / 2) * r
  };
}

/**
 * Converts pixel coordinates (x, y) to axial coordinates (q, r)
 */
export function pixelToAxial(x: number, y: number, size: number): Axial {
  const q = (Math.sqrt(3) / 3 * x - 1 / 3 * y) / size;
  const r = (2 / 3 * y) / size;
  return roundToAxial(q, r);
}

/**
 * Rounds fractional axial coordinates to the nearest integer hex
 */
function roundToAxial(q: number, r: number): Axial {
  let x = q;
  let z = r;
  let y = -x - z;

  let rx = Math.round(x);
  let ry = Math.round(y);
  let rz = Math.round(z);

  const xDiff = Math.abs(rx - x);
  const yDiff = Math.abs(ry - y);
  const zDiff = Math.abs(rz - z);

  if (xDiff > yDiff && xDiff > zDiff) {
    rx = -ry - rz;
  } else if (yDiff > zDiff) {
    ry = -rx - rz;
  } else {
    rz = -rx - ry;
  }

  return { q: rx, r: rz };
}

/**
 * Generates N hex coordinates in a spiral pattern
 */
export function getRings(n: number): Axial[] {
  const hexes: Axial[] = [{ q: 0, r: 0 }];
  if (n <= 1) return hexes;
  
  const dirs = [
    { q: 1, r: -1 }, { q: 0, r: -1 }, { q: -1, r: 0 },
    { q: -1, r: 1 }, { q: 0, r: 1 }, { q: 1, r: 0 }
  ];
  
  let radius = 1;
  while (hexes.length < n) {
    // Start at a point on the new ring
    let q = radius * dirs[4].q;
    let r = radius * dirs[4].r;
    
    for (let i = 0; i < 6; i++) {
      for (let j = 0; j < radius; j++) {
        if (hexes.length >= n) return hexes;
        hexes.push({ q, r });
        q += dirs[i].q;
        r += dirs[i].r;
      }
    }
    radius++;
  }
  return hexes;
}

/**
 * Deterministically generates a count based on a seed string
 */
export function getDeterministicCount(seed: string, min: number, max: number): number {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = ((hash << 5) - hash) + seed.charCodeAt(i);
    hash |= 0;
  }
  const normalized = Math.abs(hash) % (max - min + 1);
  return min + normalized;
}

/**
 * Calculates the bounding box and required offset for a set of hexes
 */
export function getMapBounds(
  hexes: Axial[], 
  size: number, 
  padding: number = 2
) {
  if (hexes.length === 0) {
    return { width: 1, height: 1, offsetX: 0, offsetY: 0 };
  }

  const pts = hexes.map(h => axialToPixel(h.q, h.r, size));
  
  const minX = Math.min(...pts.map(p => p.x));
  const maxX = Math.max(...pts.map(p => p.x));
  const minY = Math.min(...pts.map(p => p.y));
  const maxY = Math.max(...pts.map(p => p.y));

  const contentWidth = maxX - minX;
  const contentHeight = maxY - minY;
  
  return {
    width: contentWidth + size * padding * 2,
    height: contentHeight + size * padding * 2,
    offsetX: -minX + size * padding,
    offsetY: -minY + size * padding
  };
}
