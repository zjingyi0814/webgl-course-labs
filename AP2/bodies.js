// Orbital period and eccentricity are from the NASA Planetary Fact Sheet.
// Display radii and semimajor axes are visual units.
export const planets = [
  ['水星','mercury',.29,4.0, .51,.7,'#a89b90', .387,88,.206,.4],
  ['金星','venus',.49,5.7,.37,-.35,'#ddad64', .723,224.7,.007,2.4],
  ['地球','earth',.66,7.9,.28,2.7,'#68aeec',1,365.2,.017,.98],
  ['火星','mars',.41,10.3,.23,2.5,'#df795b',1.524,687,.094,4.4],
  ['木星','jupiter',1.20,15,.14,4.3,'#d2aa87',5.203,4331,.049,3.5],
  ['土星','saturn',1.02,19,.10,3.8,'#e0bd83',9.537,10747,.052,5.8],
  ['天王星','uranus',.74,23,.08,-2.4,'#7ac6cb',19.19,30589,.047,1.8],
  ['海王星','neptune',.72,27,.06,2.3,'#7793eb',30.07,59800,.010,.25],
].map(([label,name,radius,semiMajor,rate,day,color,au,period,eccentricity,offset]) =>
  ({label,name,radius,semiMajor,rate,day,color,au,period,eccentricity,offset}));
export const SUN_RADIUS = 2.25;
export const MOON_RADIUS = .20;
export const MOON_DISTANCE = 1.65;
export const MOON_INCLINATION = 5.14;
