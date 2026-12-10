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
uniform float directionalStrength,pointStrength;
uniform int debugMode;
uniform bool probeReady, brushed, studioFloor, textured, mapped, blinn, toon, soft, pointShadows;
uniform bool bitmapReady, normalReady, environmentReady, shadowReady;
uniform sampler2D bitmap, normalBitmap, shadowMap;
uniform samplerCube localEnvironment, environmentMap, pointDepth;
uniform mat4 lightMatrix;
uniform float mapSize, bias, pointFar;
vec3 surfaceNormal(){
  vec3 n=normalize(normalWorld)*(gl_FrontFacing?1.:-1.);
  if(!mapped||!normalReady)return n;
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
  // Estimate penumbra width from nearby blocker depths, then filter comparisons.
  float blockers=0., depthSum=0.;
  for(int i=0;i<12;i++){
    float angle=float(i)*2.399963;
    vec2 disk=vec2(cos(angle),sin(angle))*sqrt((float(i)+.5)/12.);
    float depth=texture2D(shadowMap,p.xy+disk*.008).r;
    if(depth<receiver){blockers+=1.;depthSum+=depth;}
  }
  float gap=blockers>0.?max(0.,receiver-depthSum/blockers):0.;
  float radius=clamp(.15*gap,1./mapSize,.012);
  float result=0.;
  for(int i=0;i<32;i++){
    float angle=float(i)*2.399963;
    vec2 disk=vec2(cos(angle),sin(angle))*sqrt((float(i)+.5)/32.);
    result+=step(receiver,texture2D(shadowMap,p.xy+disk*radius).r);
  }
  return result/32.;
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
  vec3 base=albedo*(textured&&bitmapReady?texture2D(bitmap,coords).rgb:vec3(1.));
  // Keep the circumferential grain band-limited at the current pixel footprint.
  float brush=0.;
  if(brushed){
    float phase=coords.y*970.;
    brush=sin(phase)*exp(-.35*fwidth(phase));
    base*=.93+.07*brush;
  }
  vec3 toPoint=pointPosition-world;
  float dist=length(toPoint), pointVisibility=1.;
  if(shadowReady&&pointShadows)pointVisibility=step(dist-.045,textureCube(pointDepth,-toPoint).r*pointFar);
  float directional=shadowReady?directionalVisibility(normalize(normalWorld)):1.;
  if(debugMode>0){
    vec3 data=n*.5+.5;
    if(debugMode==2) data=vec3(1.-directional, .38*directional, 1.-pointVisibility);
    if(debugMode==3){
      vec2 square=floor(coords*8.);
      float checker=mod(square.x+square.y,2.);
      data=mix(vec3(.20,.35,.66),vec3(.74,.87,1.),checker);
    }
    gl_FragColor=vec4(data,1.);
    return;
  }
  float sky=.63+.37*(n.y*.5+.5);
  vec3 color=components.x*ambient*base*sky*vec3(.91,.96,1.);
  color+=vec3(1.,.925,.81)*directionalStrength*directional*direct(base,n,v,lightDir);
  color+=vec3(.81,.9,1.)*(pointStrength/(1.+dist*dist*.36))*pointVisibility*direct(base,n,v,toPoint/max(dist,.001));
  vec3 reflected=reflect(-v,n);
  // Rotate the softbox reflection with the key-light azimuth.
  float angle=atan(lightDir.x,lightDir.z)-atan(-.742,.369);
  reflected.xz=mat2(cos(angle),sin(angle),-sin(angle),cos(angle))*reflected.xz;
  reflected.x=-reflected.x;
  float fresnel=pow(1.-max(0.,dot(n,v)),5.);
  float reflectWeight=opacityValue<1.?mix(.28,1.65,fresnel):.84;
  vec3 reflectedColor=environmentReady?textureCube(environmentMap,reflected,clamp(3.-exponent/40.,0.,2.5)).rgb:
    mix(vec3(.065,.084,.11),vec3(.34,.41,.54),clamp(reflected.y*.5+.5,0.,1.));
  vec3 tint=mix(vec3(1.),normalize(base+vec3(.0001)),reflectivity>.3&&reflectivity<.6?.65:0.);
  color+=components.z*specular*reflectivity*reflectWeight*reflectedColor*tint*directionalStrength*1.4;
  if(probeReady){
    vec3 localR=textureCube(localEnvironment,reflect(-v,n)).rgb;
    color+=components.z*specular*localR*(opacityValue<1.?.22:reflectivity*.85);
    if(opacityValue<1. && components.y>0.){
      vec3 through=refract(-v,n,1./1.48);
      vec3 transmitted=textureCube(localEnvironment,through).rgb;
      color=mix(color,transmitted*vec3(.72,.85,.79)+color*.32,(1.-fresnel)*.78);
    }
  }
  if(brushed) color*=1.+.035*brush;
  float rim=pow(1.-max(0.,dot(n,v)),2.);
  color+=selection*vec3(.07,.85,.58)*(.002+rim*.2);
  // Let the seamless studio floor recede into the background.
  if(studioFloor)color=mix(color,vec3(.074,.067,.060)*clamp(dot(components,vec3(.55,.45,0.)),0.,1.),
    smoothstep(5.,22.,length(world.xz)));
  gl_FragColor=vec4(color,opacityValue<1.?mix(probeReady&&components.y>0.?.77:opacityValue*.71,.85,fresnel):1.);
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

export const depthFragment = `
uniform sampler2D depthMap;
uniform vec2 viewportSize;
varying vec2 coords;
void main() {
  vec2 p=(coords-.5)*viewportSize/min(viewportSize.x,viewportSize.y)*1.11+.5;
  if (any(lessThan(p,vec2(0.)))||any(greaterThan(p,vec2(1.)))) {
    gl_FragColor=vec4(.032,.048,.074,1.); return;
  }
  float depth=texture2D(depthMap,p).r;
  float t=clamp((depth-.18)/.57,0.,1.);
  vec3 c=t<.5?mix(vec3(.09,.11,.27),vec3(.18,.49,.77),t*2.):
    mix(vec3(.18,.49,.77),vec3(.96,.83,.57),(t-.5)*2.);
  if(depth>.999) c=vec3(.075,.10,.16);
  gl_FragColor=vec4(c,1.);
}`;
