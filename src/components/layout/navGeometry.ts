export interface NotchedBarParams {
  /** Total width of the navigation bar in CSS pixels. */
  width: number;
  /** Body height of the navigation bar in CSS pixels (excluding floating crest). */
  height: number;
  /** Outer corner radius of the navigation bar. */
  cornerRadius: number;
  /** Physical x-center (from the left edge) of the active carved notch. */
  notchCenterX: number;
  /** Vertical center of the floating medallion relative to bar top (y = 0). */
  medallionCenterY?: number;
  /** Radius of the concentric carved cradle circle around the medallion. */
  cradleRadius?: number;
  /** Horizontal distance from notch center to where the top shoulder flattens out. */
  shoulderSpan?: number;
  /** Vertical depth offset on the cradle circle where shoulder fillet meets the true arc. */
  arcJoinAngleDeg?: number;
  /** Scale factor (0..1) allowing smooth collapse/expand of the notch if needed. */
  notchDepthScale?: number;
}

const fmt = (n: number): string => (Math.round(n * 100) / 100).toString();

/**
 * Generates an SVG path for a rounded floating navigation bar with a true
 * mathematically tangent semicircular cradle carved cleanly out of the top edge.
 *
 * All coordinates are physical (x=0 left edge, y=0 top bar edge), making the
 * geometry identical across RTL and LTR locales when rendered in a `dir="ltr"`
 * purely visual SVG layer.
 */
export function buildNotchedBarPath({
  width,
  height,
  cornerRadius,
  notchCenterX,
  medallionCenterY = -4,
  cradleRadius = 29.5,
  shoulderSpan = 41,
  arcJoinAngleDeg = 18,
  notchDepthScale = 1,
}: NotchedBarParams): string {
  const w = Math.max(120, width);
  const h = Math.max(48, height);
  const r = Math.min(cornerRadius, h / 2 - 2, w / 4);

  // Keep the carved notch safely centered inside the bar flanks
  const minCx = cradleRadius + 4;
  const maxCx = w - cradleRadius - 4;
  const cx = Math.max(minCx, Math.min(maxCx, notchCenterX));

  if (notchDepthScale <= 0.01) {
    return [
      `M ${fmt(r)} 0`,
      `L ${fmt(w - r)} 0`,
      `A ${fmt(r)} ${fmt(r)} 0 0 1 ${fmt(w)} ${fmt(r)}`,
      `L ${fmt(w)} ${fmt(h - r)}`,
      `A ${fmt(r)} ${fmt(r)} 0 0 1 ${fmt(w - r)} ${fmt(h)}`,
      `L ${fmt(r)} ${fmt(h)}`,
      `A ${fmt(r)} ${fmt(r)} 0 0 1 0 ${fmt(h - r)}`,
      `L 0 ${fmt(r)}`,
      `A ${fmt(r)} ${fmt(r)} 0 0 1 ${fmt(r)} 0`,
      'Z',
    ].join(' ');
  }

  // Analytical tangent join point on the concentric circular cradle
  const alpha = (arcJoinAngleDeg * Math.PI) / 180;
  const cosA = Math.cos(alpha);
  const sinA = Math.sin(alpha);
  const axL = cx - cradleRadius * cosA;
  const axR = cx + cradleRadius * cosA;
  const ayBase = medallionCenterY + cradleRadius * sinA;
  const ay = Math.max(0.5, ayBase * notchDepthScale);

  // Determine how far the shoulder extends before reaching the rounded corners.
  // When the active tab is the first or last item on a compact phone, blend smoothly
  // into the corner arc instead of pinching or protruding past the bar silhouette.
  const rawSL = cx - shoulderSpan;
  const rawSR = cx + shoulderSpan;
  const sL = Math.max(r * 0.55, rawSL);
  const sR = Math.min(w - r * 0.55, rawSR);

  // Tangency handle along the circle normal (down-and-right on left, up-and-right on right)
  const filletLen = Math.min(6.2, Math.max(2.6, ay * 0.85));
  const c2Lx = axL - filletLen * sinA;
  const c2Ly = ay - filletLen * cosA;
  const c1Lx = sL + Math.max(3, (axL - sL) * 0.52);
  const c1Ly = sL < r ? (r - sL) * 0.08 : 0;

  const c1Rx = axR + filletLen * sinA;
  const c1Ry = ay - filletLen * cosA;
  const c2Rx = sR - Math.max(3, (sR - axR) * 0.52);
  const c2Ry = sR > w - r ? (sR - (w - r)) * 0.08 : 0;

  // Adjust top-left / top-right corner start smoothly if the notch shoulder meets the corner
  const startLeftY = sL < r ? Math.max(0, r * (1 - Math.sqrt(Math.max(0, 1 - (1 - sL / r) ** 2)))) : 0;
  const endRightY =
    sR > w - r
      ? Math.max(0, r * (1 - Math.sqrt(Math.max(0, 1 - (1 - (w - sR) / r) ** 2))))
      : 0;

  const topLeftSegment =
    sL < r
      ? `M 0 ${fmt(r)} Q 0 ${fmt(startLeftY * 0.4)} ${fmt(sL)} ${fmt(startLeftY)}`
      : `M ${fmt(r)} 0 L ${fmt(sL)} 0`;

  const topRightSegment =
    sR > w - r
      ? `Q ${fmt(w)} ${fmt(endRightY * 0.4)} ${fmt(w)} ${fmt(r)}`
      : `L ${fmt(w - r)} 0 A ${fmt(r)} ${fmt(r)} 0 0 1 ${fmt(w)} ${fmt(r)}`;

  // Use a slightly larger effective sweep radius when notchDepthScale < 1
  const arcR = cradleRadius / Math.max(0.55, notchDepthScale);

  const path = [
    topLeftSegment,
    `C ${fmt(c1Lx)} ${fmt(c1Ly)} ${fmt(c2Lx)} ${fmt(c2Ly)} ${fmt(axL)} ${fmt(ay)}`,
    `A ${fmt(arcR)} ${fmt(arcR)} 0 0 0 ${fmt(axR)} ${fmt(ay)}`,
    `C ${fmt(c1Rx)} ${fmt(c1Ry)} ${fmt(c2Rx)} ${fmt(c2Ry)} ${fmt(sR)} ${fmt(endRightY)}`,
    topRightSegment,
    `L ${fmt(w)} ${fmt(h - r)}`,
    `A ${fmt(r)} ${fmt(r)} 0 0 1 ${fmt(w - r)} ${fmt(h)}`,
    `L ${fmt(r)} ${fmt(h)}`,
    `A ${fmt(r)} ${fmt(r)} 0 0 1 0 ${fmt(h - r)}`,
    `L 0 ${fmt(r)}`,
    sL < r ? '' : `A ${fmt(r)} ${fmt(r)} 0 0 1 ${fmt(r)} 0`,
    'Z',
  ]
    .filter(Boolean)
    .join(' ');

  return path;
}

/**
 * Generates just the top carved contour (used for the subtle illuminated rim arc
 * hugging the crescent cutout beneath the floating medallion).
 */
export function buildCradleGlowArc({
  notchCenterX,
  width,
  medallionCenterY = -4,
  cradleRadius = 29.5,
  arcStartDeg = 148,
  arcEndDeg = 32,
}: {
  notchCenterX: number;
  width: number;
  medallionCenterY?: number;
  cradleRadius?: number;
  arcStartDeg?: number;
  arcEndDeg?: number;
}): string {
  const minCx = cradleRadius + 4;
  const maxCx = Math.max(minCx, width - cradleRadius - 4);
  const cx = Math.max(minCx, Math.min(maxCx, notchCenterX));
  const a1 = (arcStartDeg * Math.PI) / 180;
  const a2 = (arcEndDeg * Math.PI) / 180;
  const x1 = cx + cradleRadius * Math.cos(a1);
  const y1 = medallionCenterY + cradleRadius * Math.sin(a1);
  const x2 = cx + cradleRadius * Math.cos(a2);
  const y2 = medallionCenterY + cradleRadius * Math.sin(a2);
  return `M ${fmt(x1)} ${fmt(y1)} A ${fmt(cradleRadius)} ${fmt(cradleRadius)} 0 0 0 ${fmt(x2)} ${fmt(y2)}`;
}

export interface MihrabSculptureParams {
  /** Total width of the sculpted dock in CSS pixels. */
  width: number;
  /** Main body height below the baseline roofline (y = 0). */
  bodyHeight: number;
  /** Diagonal chamfer cut on each outer corner for the octagonal Islamic silhouette. */
  chamfer?: number;
  /** Physical x-center (from left: 0) of the moving pointed Andalusian ogee dome. */
  apexX: number;
  /** Peak height (above y = 0, negative y) of the rising ogee crest. */
  domeRise?: number;
  /** Half-width span of the twin curved shoulders embracing the active route. */
  domeHalfSpan?: number;
}

/**
 * Generates an unmistakable architectural floating dock silhouette combining
 * chamfered octagonal manuscript corners with a living, traveling pointed
 * Andalusian ogee mihrab arch rising directly above the active tab.
 *
 * Uses strictly physical coordinates inside a `dir="ltr"` layer.
 */
export function buildMihrabHorizonPath({
  width,
  bodyHeight,
  chamfer = 14,
  apexX,
  domeRise = 15,
  domeHalfSpan = 48,
}: MihrabSculptureParams): string {
  const w = Math.max(140, width);
  const h = Math.max(48, bodyHeight);
  const c = Math.min(chamfer, h * 0.28, w * 0.08);
  const half = Math.min(domeHalfSpan, w * 0.24);
  const rise = Math.max(0, domeRise);

  const minApex = c + half * 0.58;
  const maxApex = Math.max(minApex, w - c - half * 0.58);
  const cx = Math.max(minApex, Math.min(maxApex, apexX));

  const leftFoot = Math.max(c, cx - half);
  const rightFoot = Math.min(w - c, cx + half);
  const lSpan = cx - leftFoot;
  const rSpan = rightFoot - cx;

  // Pointed Andalusian ogee bezier handles (soft concave lift -> crisp jewel peak)
  const lc1x = leftFoot + lSpan * 0.44;
  const lc1y = 0;
  const lc2x = cx - lSpan * 0.26;
  const lc2y = -rise;

  const rc1x = cx + rSpan * 0.26;
  const rc1y = -rise;
  const rc2x = rightFoot - rSpan * 0.44;
  const rc2y = 0;

  return [
    `M ${fmt(c)} 0`,
    `L ${fmt(leftFoot)} 0`,
    `C ${fmt(lc1x)} ${fmt(lc1y)} ${fmt(lc2x)} ${fmt(lc2y)} ${fmt(cx)} ${fmt(-rise)}`,
    `C ${fmt(rc1x)} ${fmt(rc1y)} ${fmt(rc2x)} ${fmt(rc2y)} ${fmt(rightFoot)} 0`,
    `L ${fmt(w - c)} 0`,
    `L ${fmt(w)} ${fmt(c)}`,
    `L ${fmt(w)} ${fmt(h - c)}`,
    `L ${fmt(w - c)} ${fmt(h)}`,
    `L ${fmt(c)} ${fmt(h)}`,
    `L 0 ${fmt(h - c)}`,
    `L 0 ${fmt(c)}`,
    'Z',
  ].join(' ');
}

/**
 * Generates solely the luminous upper horizon filament tracing the traveling
 * ogee mihrab crest so molten-gold light rides smoothly along the apex.
 */
export function buildMihrabCrownFilament({
  width,
  chamfer = 14,
  apexX,
  domeRise = 15,
  domeHalfSpan = 48,
}: Omit<MihrabSculptureParams, 'bodyHeight'>): string {
  const w = Math.max(140, width);
  const c = Math.min(chamfer, w * 0.08);
  const half = Math.min(domeHalfSpan, w * 0.24);
  const rise = Math.max(0, domeRise);

  const minApex = c + half * 0.58;
  const maxApex = Math.max(minApex, w - c - half * 0.58);
  const cx = Math.max(minApex, Math.min(maxApex, apexX));

  const leftFoot = Math.max(c, cx - half);
  const rightFoot = Math.min(w - c, cx + half);
  const lSpan = cx - leftFoot;
  const rSpan = rightFoot - cx;

  return [
    `M ${fmt(Math.max(c, leftFoot - 18))} 0`,
    `L ${fmt(leftFoot)} 0`,
    `C ${fmt(leftFoot + lSpan * 0.44)} 0 ${fmt(cx - lSpan * 0.26)} ${fmt(-rise)} ${fmt(cx)} ${fmt(-rise)}`,
    `C ${fmt(cx + rSpan * 0.26)} ${fmt(-rise)} ${fmt(rightFoot - rSpan * 0.44)} 0 ${fmt(rightFoot)} 0`,
    `L ${fmt(Math.min(w - c, rightFoot + 18))} 0`,
  ].join(' ');
}

/**
 * Computes exact SVG polygon points for an 8-pointed Rub-el-Hizb Islamic star
 * centered at (cx, cy) with outer radius R and inner notch radius r.
 */
export function buildEightPointStarPoints(
  cx: number,
  cy: number,
  outerRadius: number,
  innerRadius: number
): string {
  const pts: string[] = [];
  for (let i = 0; i < 16; i += 1) {
    const angle = (i * Math.PI) / 8 - Math.PI / 2;
    const rad = i % 2 === 0 ? outerRadius : innerRadius;
    pts.push(`${fmt(cx + rad * Math.cos(angle))},${fmt(cy + rad * Math.sin(angle))}`);
  }
  return pts.join(' ');
}

