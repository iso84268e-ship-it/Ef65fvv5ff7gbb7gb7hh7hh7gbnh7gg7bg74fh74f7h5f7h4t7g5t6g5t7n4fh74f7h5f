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
