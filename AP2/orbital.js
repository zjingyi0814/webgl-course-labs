export const SOLAR_OCCLUSION_RADIUS = .75;
const TAU = Math.PI * 2;

export function positionOnOrbit(meanAnomaly, eccentricity, semiMajor) {
  const M = ((meanAnomaly + Math.PI) % TAU + TAU) % TAU - Math.PI;
  let E = M;
  for (let step = 0; step < 5; step++) {
    E -= (E - eccentricity * Math.sin(E) - M) / (1 - eccentricity * Math.cos(E));
  }
  const x = Math.cos(E) - eccentricity;
  const z = Math.sqrt(1 - eccentricity ** 2) * Math.sin(E);
  return { angle: Math.atan2(z, x), distance: semiMajor * Math.hypot(x, z) };
}

export function coveredFraction(a, b, d) {
  if (d >= a + b) return 0;
  if (d <= Math.abs(a - b)) return Math.min(1, (b / a) ** 2);
  const clamp = x => Math.max(-1, Math.min(1, x));
  const segment = (r, s, x) => r ** 2 * Math.acos(clamp((x * x + r * r - s * s) / (2 * x * r)));
  const triangle = Math.sqrt(Math.max(0, (-d + a + b) * (d + a - b) * (d - a + b) * (d + a + b))) * .5;
  return Math.max(0, Math.min(1, (segment(a, b, d) + segment(b, a, d) - triangle) / (Math.PI * a * a)));
}

export const occultationGLSL = `
float occultation(vec3 source, vec3 body, float bodyRadius) {
  float sourceDistance = length(source), bodyDistance = length(body);
  if (bodyRadius <= 0. || bodyDistance >= sourceDistance || dot(source,body) <= 0.) return 0.;
  float a = asin(clamp(${SOLAR_OCCLUSION_RADIUS.toFixed(2)}/sourceDistance,0.,1.));
  float b = asin(clamp(bodyRadius/bodyDistance,0.,1.));
  float d = acos(clamp(dot(source/sourceDistance,body/bodyDistance),-1.,1.));
  if (d >= a+b) return 0.;
  if (d <= abs(a-b)) return min(1., (b*b)/(a*a));
  float aSector = a*a*acos(clamp((d*d+a*a-b*b)/(2.*d*a),-1.,1.));
  float bSector = b*b*acos(clamp((d*d+b*b-a*a)/(2.*d*b),-1.,1.));
  float triangle = .5*sqrt(max(0.,(-d+a+b)*(d+a-b)*(d-a+b)*(d+a+b)));
  return clamp((aSector+bSector-triangle)/(3.14159265*a*a),0.,1.);
}`;
