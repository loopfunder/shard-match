// All geometry used for acceptance stays on the integer lattice.
export function rotate([x, y], quarter) {
  return [
    [x, y],
    [-y, x],
    [-x, -y],
    [y, -x],
  ][quarter];
}
export function transform(point, placement) {
  const [x, y] = rotate(point, placement.angle_mdeg / 90000);
  return [x + placement.x, y + placement.y];
}
export function trianglesOverlap(a, b) {
  // Strict separating axis theorem. A shared boundary has zero area.
  for (const tri of [a, b])
    for (let i = 0; i < 3; i++) {
      const p = tri[i],
        q = tri[(i + 1) % 3],
        dx = q[0] - p[0],
        dy = q[1] - p[1];
      const project = ([x, y]) => dx * y - dy * x;
      const left = a.map(project),
        right = b.map(project);
      if (
        Math.max(...left) <= Math.min(...right) ||
        Math.max(...right) <= Math.min(...left)
      )
        return false;
    }
  return true;
}
export function bounds(points) {
  const xs = points.map((p) => p[0]),
    ys = points.map((p) => p[1]);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}
const boxOverlap = (a, b) =>
  a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
export function solid(shard, placement) {
  const center = transform(shard.center, placement);
  const outline = shard.edges.flatMap((e) =>
    e.points.slice(0, -1).map((p) => transform(p, placement)),
  );
  const triangles = outline.map((p, i) => [
    center,
    p,
    outline[(i + 1) % outline.length],
  ]);
  return {
    box: bounds(outline),
    faces: triangles.map((points) => ({ points, box: bounds(points) })),
  };
}
export function overlap(a, b) {
  if (!boxOverlap(a.box, b.box)) return false;
  for (const x of a.faces)
    for (const y of b.faces)
      if (boxOverlap(x.box, y.box) && trianglesOverlap(x.points, y.points))
        return true;
  return false;
}
export function pigmentMatches(a, b) {
  let match = 0;
  for (let i = 0; i < 16; i++)
    if (a[i] === b[15 - i]) match++;
  return match;
}
export function seamCheck(e, f, p, q) {
  const a = e.points.map((v) => transform(v, p)),
    b = f.points.map((v) => transform(v, q)).reverse();
  if (e.border || f.border)
    throw Error('a frame edge cannot certify a fracture');
  if (
    a.length !== b.length ||
    a.some(([x, y], i) => x !== b[i][0] || y !== b[i][1])
  )
    throw Error(
      'align all reversed fracture vertices exactly (0 mm residual required)',
    );
  const match = pigmentMatches(e.band, f.band);
  // Round each segment to the nearest micrometre before summing.
  const length = a.slice(1).reduce((sum, [x, y], i) => {
    const dx = x - a[i][0],
      dy = y - a[i][1],
      squared = 10000 * (dx * dx + dy * dy);
    let low = 0,
      high = 1200000;
    // 21 bisections cover every permitted base-geometry segment in micrometres.
    for (let step = 0; step < 21 && high - low > 1; step++) {
      const mid = Math.floor((low + high) / 2);
      if (mid * mid <= squared) low = mid;
      else high = mid;
    }
    return sum + low + Number(4 * squared >= (2 * low + 1) ** 2);
  }, 0);
  return { match, length };
}
