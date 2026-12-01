import {BackSide, FrontSide, Matrix4, Vector3} from './vendor/three.module.min.js';

const EPSILON = 1e-8;

export function createPicker() {
  const worldOrigin = new Vector3(), worldEnd = new Vector3();
  const inverse = new Matrix4(), origin = new Vector3(), direction = new Vector3();
  const a = new Vector3(), b = new Vector3(), c = new Vector3();
  const edgeAB = new Vector3(), edgeAC = new Vector3();
  const p = new Vector3(), fromA = new Vector3(), q = new Vector3();
  const toCenter = new Vector3();

  function triangleDistance(side) {
    edgeAB.subVectors(b, a);
    edgeAC.subVectors(c, a);
    p.crossVectors(direction, edgeAC);
    const determinant = edgeAB.dot(p);
    if (Math.abs(determinant) <= EPSILON) return Infinity;
    if (side === FrontSide && determinant < 0) return Infinity;
    if (side === BackSide && determinant > 0) return Infinity;

    const inverseDeterminant = 1 / determinant;
    fromA.subVectors(origin, a);
    const u = fromA.dot(p) * inverseDeterminant;
    if (u < 0 || u > 1) return Infinity;
    q.crossVectors(fromA, edgeAB);
    const v = direction.dot(q) * inverseDeterminant;
    if (v < 0 || u + v > 1) return Infinity;
    const distance = edgeAC.dot(q) * inverseDeterminant;
    return distance >= 0 ? distance : Infinity;
  }

  return function pick(camera, ndcX, ndcY, meshes) {
    worldOrigin.set(ndcX, ndcY, -1).unproject(camera);
    worldEnd.set(ndcX, ndcY, 1).unproject(camera);
    let closest = 1, selected;

    for (const mesh of meshes) {
      if (!mesh.visible || !mesh.isMesh) continue;
      const {geometry, material} = mesh;
      const positions = geometry.attributes.position;
      if (!positions) continue;

      inverse.copy(mesh.matrixWorld).invert();
      origin.copy(worldOrigin).applyMatrix4(inverse);
      // Preserve the ray parameter with two transformed points. Normalizing
      // each mesh-local direction would make hit distances incomparable.
      direction.copy(worldEnd).applyMatrix4(inverse).sub(origin);

      if (!geometry.boundingSphere) geometry.computeBoundingSphere();
      const bound = geometry.boundingSphere;
      toCenter.subVectors(bound.center, origin);
      const projection = toCenter.dot(direction);
      const separation = toCenter.lengthSq() - projection ** 2 / direction.lengthSq();
      if (separation > bound.radius ** 2) continue;

      const index = geometry.index;
      const first = geometry.drawRange.start;
      const last = Math.min(index?.count ?? positions.count, first + geometry.drawRange.count);
      for (let i = first; i + 2 < last; i += 3) {
        a.fromBufferAttribute(positions, index ? index.getX(i) : i);
        b.fromBufferAttribute(positions, index ? index.getX(i + 1) : i + 1);
        c.fromBufferAttribute(positions, index ? index.getX(i + 2) : i + 2);
        const distance = triangleDistance(material.side);
        if (distance < closest) {
          closest = distance;
          selected = mesh;
        }
      }
    }
    return selected;
  };
}
