// Intersect the viewing ray with padded spheres and keep the camera on the
// target side of the first obstruction whenever there is room.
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
  intervals.sort((a, b) => a.entry - b.entry);
  let distance = Math.max(wanted, minimum);
  for (const {entry, exit} of intervals) {
    if (entry >= distance) break;
    if (exit <= minimum) continue;
    if (entry >= minimum) return entry;
    if (distance < exit) distance = exit;
    minimum = Math.max(minimum, exit);
  }
  return distance;
}
