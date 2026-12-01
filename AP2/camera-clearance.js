// Only correct a camera position that actually lands inside a padded sphere.
// An obstruction elsewhere along the ray is ordinary scene occlusion.
export function clearCameraDistance(target, direction, wanted, minimum, bodies, padding) {
  const intervals = [];
  for (const {center, radius} of bodies) {
    const x = center.x - target.x;
    const y = center.y - target.y;
    const z = center.z - target.z;
    const along = x * direction.x + y * direction.y + z * direction.z;
    const perpendicularSquared = x * x + y * y + z * z - along * along;
    const discriminant = (radius + padding) ** 2 - perpendicularSquared;
    if (discriminant <= 0) continue;
    const half = Math.sqrt(discriminant);
    const entry = along - half;
    const exit = along + half;
    if (exit > minimum) intervals.push({entry, exit});
  }
  const distance = Math.max(wanted, minimum);
  intervals.sort((a, b) => a.entry - b.entry);
  for (let i = 0; i < intervals.length; i++) {
    const entry = intervals[i].entry;
    let exit = intervals[i].exit;
    while (i + 1 < intervals.length && intervals[i + 1].entry <= exit) {
      exit = Math.max(exit, intervals[++i].exit);
    }
    if (entry >= distance) break;
    if (distance < exit) {
      return entry >= minimum && distance - entry <= exit - distance ? entry : exit;
    }
  }
  return distance;
}
