export const vertex = `
varying vec3 world, normalWorld;
varying vec2 coords;
void main(){
  vec4 p=modelMatrix*vec4(position,1.0);
  world=p.xyz;
  normalWorld=(vec4(normalMatrix*normal,0.0)*viewMatrix).xyz;
  coords=uv;
  gl_Position=projectionMatrix*viewMatrix*p;
}`;

export const fragment = `
varying vec3 world, normalWorld;
varying vec2 coords;
uniform vec3 albedo, lightDir, pointPosition;
uniform vec3 components;
uniform float ambient, specular, exponent, reflectivity, opacityValue, selection;
uniform bool textured, mapped, blinn, toon, soft, pointShadows;
uniform sampler2D bitmap, normalBitmap, shadowMap;
uniform samplerCube environmentMap, pointDepth;
uniform mat4 lightMatrix;
uniform float mapSize, bias, pointFar;
vec3 surfaceNormal(){
  vec3 n=normalize(normalWorld)*(gl_FrontFacing?1.:-1.);
  if(!mapped)return n;
  vec3 px=dFdx(world), py=dFdy(world);
  vec2 dx=dFdx(coords), dy=dFdy(coords);
  vec3 t=cross(py,n)*dx.x+cross(n,px)*dy.x;
  vec3 b=cross(py,n)*dx.y+cross(n,px)*dy.y;
  float scale=inversesqrt(max(max(dot(t,t),dot(b,b)),1.e-10));
  vec3 sampleNormal=texture2D(normalBitmap,coords).xyz*2.-1.;
  return normalize(mat3(t*scale,b*scale,n)*sampleNormal);
}
float directionalVisibility(vec3 n){
  vec4 clip=lightMatrix*vec4(world,1.);
  vec3 p=clip.xyz/clip.w*.5+.5;
  if(any(lessThan(p,vec3(0.)))||any(greaterThan(p,vec3(1.))))return 1.;
  float receiver=p.z-bias*(1.+2.*(1.-max(dot(n,lightDir),0.)));
  if(!soft)return step(receiver,texture2D(shadowMap,p.xy).r);
  float result=0.;
  for(int x=-1;x<=1;x++)for(int y=-1;y<=1;y++)
    result+=step(receiver,texture2D(shadowMap,p.xy+vec2(float(x),float(y))/mapSize).r);
  return result/9.;
}
vec3 direct(vec3 base,vec3 n,vec3 v,vec3 l){
  float nl=max(0.,dot(n,l));
  float highlight=0.;
  if(nl>0.){
    float a=blinn?dot(n,normalize(l+v)):dot(reflect(-l,n),v);
    highlight=pow(max(0.,a),blinn?exponent*4.:exponent);
  }
  if(toon){nl=floor(nl*4.99)/4.; highlight=step(.45,highlight);}
  return components.y*nl*base + vec3(components.z*specular*highlight);
}
void main(){
  vec3 n=surfaceNormal(), v=normalize(cameraPosition-world);
  vec3 base=albedo*(textured?texture2D(bitmap,coords).rgb:vec3(1.));
  vec3 toPoint=pointPosition-world;
  float dist=length(toPoint), pointVisibility=1.;
  if(pointShadows)pointVisibility=step(dist-.045,textureCube(pointDepth,-toPoint).r*pointFar);
  vec3 color=components.x*ambient*base;
  color+=vec3(.98,.94,.84)*directionalVisibility(n)*direct(base,n,v,lightDir);
  color+=vec3(1.,.55,.28)*(2.8/(1.+dist*dist*.36))*pointVisibility*direct(base,n,v,toPoint/max(dist,.001));
  vec3 reflected=reflect(-v,n);
  reflected.x=-reflected.x;
  color+=components.z*reflectivity*textureCube(environmentMap,reflected).rgb;
  float rim=pow(1.-max(0.,dot(n,v)),2.);
  color+=selection*vec3(.07,.85,.58)*(.08+rim*.8);
  gl_FragColor=vec4(color,opacityValue);
  #include <colorspace_fragment>
}`;

export const pointVertex = `
varying vec3 world;
void main(){
  world=(modelMatrix*vec4(position,1.)).xyz;
  gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
}`;
export const pointFragment = `
uniform vec3 pointPosition;
uniform float pointFar;
varying vec3 world;
void main(){gl_FragColor=vec4(vec3(length(world-pointPosition)/pointFar),1.);}
`;
