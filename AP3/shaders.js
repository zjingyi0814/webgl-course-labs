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
uniform bool textured, mapped, blinn, toon, soft, pointShadows;
uniform bool bitmapReady, normalReady, environmentReady, shadowReady;
uniform sampler2D bitmap, normalBitmap, shadowMap;
uniform samplerCube environmentMap, pointDepth;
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
  vec3 base=albedo*(textured&&bitmapReady?texture2D(bitmap,coords).rgb:vec3(1.));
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
  vec3 color=components.x*ambient*base;
  color+=vec3(.94,.97,1.)*directionalStrength*directional*direct(base,n,v,lightDir);
  color+=vec3(1.,.66,.39)*(pointStrength/(1.+dist*dist*.36))*pointVisibility*direct(base,n,v,toPoint/max(dist,.001));
  vec3 reflected=reflect(-v,n);
  reflected.x=-reflected.x;
  float fresnel=pow(1.-max(0.,dot(n,v)),5.);
  float reflectWeight=opacityValue<1.?mix(.28,1.65,fresnel):.84;
  vec3 reflectedColor=environmentReady?textureCube(environmentMap,reflected).rgb:
    mix(vec3(.065,.084,.11),vec3(.34,.41,.54),clamp(reflected.y*.5+.5,0.,1.));
  color+=components.z*reflectivity*reflectWeight*reflectedColor;
  float rim=pow(1.-max(0.,dot(n,v)),2.);
  color+=selection*vec3(.07,.85,.58)*(.08+rim*.8);
  gl_FragColor=vec4(color,opacityValue<1.?mix(opacityValue*.71,.78,fresnel):1.);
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
