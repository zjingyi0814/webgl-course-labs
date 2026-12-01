import * as T from './vendor/three.module.min.js';
import {planets,SUN_RADIUS,MOON_RADIUS,MOON_DISTANCE,MOON_INCLINATION} from './bodies.js';
import {positionOnOrbit,coveredFraction,occultationGLSL,SOLAR_OCCLUSION_RADIUS} from './orbital.js';
import {clearCameraDistance} from './camera-clearance.js?v=2';
import {mat4,rotate,translate,mult,flatten} from './Common/MV.js';
import {trackball} from './trackball.js?v=2';
import {view,hint,section,note,button,select,range,check,setHud,setMetrics,revealScene} from './ui.js?v=2';

const renderer = new T.WebGLRenderer({antialias:true});
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.6));
view.prepend(renderer.domElement);
const scene = new T.Scene();
scene.background = new T.Color('#080e1b');
const perspective = new T.PerspectiveCamera(37,.9,.05,250);
const ortho = new T.OrthographicCamera(-1,1,1,-1,.05,360);
const orthographicEyeDistance = 165;
const pivot = new T.Vector3(), attitude = new T.Quaternion();
const initialEye = new T.Vector3(0,.88,1).normalize();
const up = new T.Vector3(0,1,0);
let projection = 'perspective', mode = 'system', tour = true, paused = false;
let revolution = 1, rotation = 1, tilt = 23.5, orbitTime = 0, spinTime = 0;
const systemDistance = 76;
let distance = systemDistance, phase = -.32, last = 0, blend = 1;
let truePeriod = false, eclipseOffset = 0, tracked = null;
const from = new T.Quaternion();
const sphere = new T.SphereGeometry(1,56,36);
const load = new T.TextureLoader();
const textureCount=planets.length+2;
const anisotropy=Math.min(4,renderer.capabilities.getMaxAnisotropy());
let decodedTextures=0, failedTextures=0;
let sunThumbnailSettled=false;
const pendingUploads=[];
let uploadScheduled=false;
const earthCenter = new T.Vector3(), moonCenter = new T.Vector3();
let width=0,height=0;

function scheduleTextureUpload(){
  if(uploadScheduled||pendingUploads.length===0)return;
  uploadScheduled=true;
  setTimeout(()=>{
    const upload=()=>{
      const {map,uniforms}=pendingUploads.shift();
      renderer.initTexture(map);
      const previous=uniforms.surfaceMap.value;
      uniforms.surfaceMap.value=map;
      uniforms.textureReady.value=true;
      previous?.dispose();
      decodedTextures++;
      uploadScheduled=false;
      scheduleTextureUpload();
    };
    if('requestIdleCallback' in window)window.requestIdleCallback(upload,{timeout:300});
    else requestAnimationFrame(upload);
  },72);
}

function surface(name,radius,fallbackColor,blocker,blockRadius,emission = false) {
  const uniforms={
    surfaceMap:{value:null}, textureReady:{value:false}, baseColor:{value:new T.Color(fallbackColor)},
    blocker:{value:blocker}, blockRadius:{value:blockRadius}, emission:{value:emission}
  };
  const mesh = new T.Mesh(sphere, new T.ShaderMaterial({
    uniforms,
    vertexShader:`
      varying vec2 coords; varying vec3 world; varying vec3 normalWorld;
      void main(){
        coords=uv; world=(modelMatrix*vec4(position,1.)).xyz;
        normalWorld=mat3(modelMatrix)*normal;
        gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
      }`,
    fragmentShader:`
      uniform sampler2D surfaceMap; uniform vec3 blocker; uniform float blockRadius; uniform bool emission;
      uniform bool textureReady; uniform vec3 baseColor;
      varying vec2 coords; varying vec3 world; varying vec3 normalWorld;
      ${occultationGLSL}
      void main(){
        vec3 albedo=textureReady?texture2D(surfaceMap,coords).rgb:baseColor;
        vec3 light=normalize(-world);
        vec3 n=normalize(normalWorld);
        float shadow=1.-occultation(-world,blocker-world,blockRadius);
        float diffuse=max(0.,dot(n,light));
        float rim=pow(1.-max(0.,dot(n,normalize(cameraPosition-world))),3.8);
        vec3 color=emission?min(albedo*1.15,vec3(1.,.66,.24)):albedo*(.095+1.42*diffuse*shadow)+albedo*.12*rim;
        gl_FragColor=vec4(color,1.);
        #include <colorspace_fragment>
      }`
  }));
  mesh.scale.setScalar(radius);
  if(emission){
    const preview=document.querySelector('#sun-preview')?.textContent.trim();
    if(!preview)sunThumbnailSettled=true;
    else load.load('data:image/jpeg;base64,'+preview,map=>{
      sunThumbnailSettled=true;
      if(uniforms.textureReady.value){map.dispose();return;}
      map.colorSpace=T.SRGBColorSpace;
      uniforms.surfaceMap.value=map;
      uniforms.textureReady.value=true;
    },undefined,()=>{sunThumbnailSettled=true;});
  }
  load.load('assets/'+name+'.jpg?v=2',async map=>{
    map.colorSpace=T.SRGBColorSpace;
    map.anisotropy=anisotropy;
    try {
      if(map.image.decode)await map.image.decode();
    } catch {
      failedTextures++;
      map.dispose();
      return;
    }
    pendingUploads.push({map,uniforms});
    scheduleTextureUpload();
  },undefined,()=>failedTextures++);
  return mesh;
}
function circle(radius,color,eccentricity=0) {
  const points = Array.from({length:256},(_,i) => {
    const angle = i*Math.PI/128;
    return new T.Vector3(radius*(Math.cos(angle)-eccentricity),0,-radius*Math.sqrt(1-eccentricity**2)*Math.sin(angle));
  });
  return new T.LineLoop(new T.BufferGeometry().setFromPoints(points),new T.LineBasicMaterial({color,transparent:true,opacity:.43}));
}
let seed = 8621;
const random = () => ((seed = Math.imul(1664525,seed)+1013904223|0)>>>0)/4294967296;
const stars = [], debris = [], colors = [];
for(let i=0;i<4900;i++){
  const y=2*random()-1, a=random()*Math.PI*2, r=Math.sqrt(1-y*y);
  stars.push(122*r*Math.cos(a),122*y,122*r*Math.sin(a));
}
for(let i=0;i<1650;i++){
  const a=random()*Math.PI*2,r=11.6+2.25*random();
  debris.push(r*Math.cos(a),(random()-.5)*.52,r*Math.sin(a));
  const color=new T.Color().setHSL(.05+.09*random(),.3,.18+.36*random());
  colors.push(color.r,color.g,color.b);
}
function points(data,options) {
  const geo = new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(data,3));
  const cloud = new T.Points(geo,new T.PointsMaterial(options));
  scene.add(cloud);
  return cloud;
}
points(stars,{color:0x8296b5,size:1.15,sizeAttenuation:false,transparent:true,opacity:.51});
const belt = points(debris,{size:1.5,sizeAttenuation:false,vertexColors:true});
belt.geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3));
const lines = new T.Group();
scene.add(lines);
const gridPoints = [];
for (let i = 0; i < 24; i++) {
  const a = i*Math.PI/12, length = i%6===0 ? 1.4 : .55;
  gridPoints.push(new T.Vector3(28.7*Math.cos(a),0,28.7*Math.sin(a)),
    new T.Vector3((28.7+length)*Math.cos(a),0,(28.7+length)*Math.sin(a)));
}
lines.add(new T.LineSegments(new T.BufferGeometry().setFromPoints(gridPoints),
  new T.LineBasicMaterial({color:0x47617d,transparent:true,opacity:.65})));
const sun = surface('sun',SUN_RADIUS,'#ef852a',new T.Vector3(),0,true);
scene.add(sun);
const coronaCanvas=document.createElement('canvas');
coronaCanvas.width=coronaCanvas.height=256;
const coronaContext=coronaCanvas.getContext('2d');
const coronaRamp=coronaContext.createRadialGradient(128,128,0,128,128,128);
for (const [position, color] of [[0,'rgba(255,218,137,.62)'],[.28,'rgba(255,168,62,.50)'],[.44,'rgba(250,126,41,.23)'],[.66,'rgba(235,91,32,.045)'],[1,'rgba(235,91,32,0)']]) {
  coronaRamp.addColorStop(position,color);
}
coronaContext.fillStyle=coronaRamp;
coronaContext.fillRect(0,0,256,256);
const coronaMap=new T.CanvasTexture(coronaCanvas);
coronaMap.colorSpace=T.SRGBColorSpace;
const corona=new T.Sprite(new T.SpriteMaterial({map:coronaMap,blending:T.AdditiveBlending,depthWrite:false}));
corona.scale.setScalar(12);
scene.add(corona);
const nodes = planets.map(data => {
  const {label,name,radius,semiMajor,color,eccentricity}=data;
  const orbit = new T.Group(), center = new T.Group(), axis = new T.Group(), spin = new T.Group();
  scene.add(orbit);
  orbit.add(center); center.position.x = semiMajor;
  center.add(axis); axis.add(spin);
  const mesh = surface(name,radius,color,moonCenter,name==='earth'?MOON_RADIUS:0);
  spin.add(mesh);
  const line = circle(semiMajor,color,eccentricity);
  lines.add(line);
  if(name==='saturn') {
    for(let band=0;band<24;band++){
      const inner=1.29+band*.038;
      if(band===12 || band===13) continue;
      const ring = new T.Mesh(new T.RingGeometry(radius*inner,radius*(inner+.038),128),new T.MeshBasicMaterial({
        color:new T.Color().setHSL(.105+.025*random(),.27,.35+.30*random()),side:T.DoubleSide,transparent:true,opacity:.88
      }));
      ring.rotation.x=Math.PI/2;
      axis.add(ring);
    }
    axis.rotation.z=.46;
  }
  const tag=document.createElement('span');
  tag.textContent=label;
  tag.className='planet-tag';
  view.append(tag);
  return {...data,meanAnomaly:data.offset,orbit,center,axis,spin,tag,worldCenter:new T.Vector3()};
});
const earth = nodes[2];
const lunarPlane = new T.Group(), moon = new T.Group();
earth.center.add(lunarPlane); lunarPlane.add(moon);
moon.matrixAutoUpdate = false;
moon.add(surface('moon',MOON_RADIUS,'#a8a6a2',earthCenter,earth.radius));
const lunarInclination = flatten(rotate(MOON_INCLINATION,[1,0,0]));
const alignedLunarPlane = flatten(mat4());
const lunarTranslation = translate(MOON_DISTANCE,0,0);
const worldTag = new T.Vector3(), targetAttitude = new T.Quaternion();
const eyeDirection = new T.Vector3();
const cameraSolids = [
  {center:new T.Vector3(),radius:SUN_RADIUS},
  ...nodes.map(node=>({center:node.worldCenter,radius:node.radius})),
  {center:moonCenter,radius:MOON_RADIUS}
];
const tempCam = new T.PerspectiveCamera();
const referencePoint = new T.Vector3(), towardsSun = new T.Vector3(), towardsOccluder = new T.Vector3();

section('视角与漫游');
const projectionSelect = select('投影',[['perspective','透视'],['orthographic','正交']],v => projection=v);
const tourButton = button('切换自动漫游', () => {
  if (mode!=='system') setMode('system');
  else if(tour) tour=false;
  else resume();
});
const pauseButton = button('暂停 / 继续',() => paused=!paused);
button('复位',() => setMode('system'));
const bodySelect = select('跟踪天体',[['all','全景'],...nodes.map(node=>[node.name,node.label])],value=>{
  if(mode!=='system') setMode('system');
  tracked=nodes.find(node=>node.name===value)??null;
  bodySelect.value=value;
  distance=tracked?Math.max(5.5,tracked.radius*7):systemDistance;
  if(tracked)tour=false;
  else resume();
});
section('天体运动');
range('公转速度',1,0,6,.05,v => revolution=v);
range('自转速度',1,0,6,.05,v => rotation=v);
range('地轴倾角',23.5,0,90,.1,v => tilt=v);
check('显示轨道线',true,v => {lines.visible=v;});
check('按实际周期比',false,v=>truePeriod=v);
section('食现象');
const modeSelect = select('演示视点',[['system','太阳系全景'],['earth','地月局部'],['solar','日食 · 地球受影'],['lunar','月食 · 月球受影']],setMode);
const eclipseControl=range('月球相位偏移',0,-45,45,1,v=>eclipseOffset=v);
eclipseControl.input.disabled=true;
note('角度从中心食开始计量 · 0° 对准');
function resume(){
  from.copy(attitude); blend=0; tour=true;
}
function setMode(value){
  mode=value; modeSelect.value=value; tracked=null; bodySelect.value='all';
  eclipseControl.input.disabled=value!=='solar'&&value!=='lunar';
  distance=value==='system'?systemDistance:value==='earth'?9:6.3;
  if(value==='system'){pivot.set(0,0,0);phase=-.32;resume();}
  else {tour=false;tempCam.position.set(...(value==='solar'?[-3,2.1,2.3]:value==='lunar'?[-3,1.65,2.3]:[2,2.4,4.5]));
    tempCam.lookAt(0,0,0); attitude.copy(tempCam.quaternion);}
}
document.addEventListener('keydown',e=>{
  if(e.repeat||e.ctrlKey||e.metaKey||e.altKey)return;
  if(e.code==='KeyO'){
    e.preventDefault();
    projection=projection==='perspective'?'orthographic':'perspective';
    projectionSelect.value=projection;
  }
  if(e.code==='Space'&&!/INPUT|SELECT|BUTTON/.test(e.target.tagName)){
    e.preventDefault();paused=!paused;
  }
});
trackball(renderer.domElement,()=>{tour=false;},q=>attitude.multiply(q).normalize());
renderer.domElement.addEventListener('wheel',e=>{
  e.preventDefault(); distance=T.MathUtils.clamp(distance*Math.exp(e.deltaY*.001),2.8,135);
},{passive:false});
const modeHints={
  system:'拖拽轨迹球 · 滚轮缩放 · O 切换投影 · 空格暂停',
  earth:'地月近景 · 月球轨道相对黄道倾斜 5.14°。',
  solar:'太阳 → 月球 → 地球 · 调节相位偏移，观察本影和半影迁移。',
  lunar:'太阳 → 地球 → 月球 · 月面变暗，偏离对准位置后恢复受光。'
};
function referenceCoverage(center, receiverRadius, blockerCenter, blockerRadius){
  referencePoint.copy(center).addScaledVector(center,-receiverRadius/center.length());
  towardsSun.copy(referencePoint).negate();
  towardsOccluder.copy(blockerCenter).sub(referencePoint);
  if(towardsOccluder.length()>=towardsSun.length()||towardsOccluder.dot(towardsSun)<=0) return 0;
  return coveredFraction(Math.asin(SOLAR_OCCLUSION_RADIUS/towardsSun.length()),
    Math.asin(blockerRadius/towardsOccluder.length()),towardsSun.angleTo(towardsOccluder));
}
function updateMetrics(eclipse){
  if(eclipse){
    const solar=mode==='solar';
    const fraction=solar?referenceCoverage(earthCenter,earth.radius,moonCenter,MOON_RADIUS):
      referenceCoverage(moonCenter,MOON_RADIUS,earthCenter,earth.radius);
    setMetrics([['受光天体',solar?'地球':'月球'],['向日点遮光率',(fraction*100).toFixed(1)+'%'],
      ['月球相位偏移',eclipseOffset.toFixed(0)+'°'],['尺度','教学缩放']]);
  }else if(tracked){
    setMetrics([['跟踪天体',tracked.label],['半长轴',tracked.au.toFixed(3)+' AU'],
      ['公转周期',tracked.period.toLocaleString('en-US')+' d'],['偏心率',tracked.eccentricity.toFixed(3)]]);
  }else{
    setMetrics([['轨道采样','8 × 256'],['地轴倾角',tilt.toFixed(1)+'°'],
      ['月轨倾角',MOON_INCLINATION.toFixed(2)+'°'],['时间基准',truePeriod?'实际周期比':'演示速率']]);
  }
}
let nextMetrics=0;
function animate(now){
  const dt=Math.min(last?(now-last)/1000:0,.05);last=now;
  if(!paused){orbitTime+=dt*revolution;spinTime+=dt*rotation;}
  const eclipse=mode==='solar'||mode==='lunar';
  for(const node of nodes){
    const rate=truePeriod ? .28*earth.period/node.period : node.rate;
    if(!paused)node.meanAnomaly=(node.meanAnomaly+dt*revolution*rate)%(2*Math.PI);
    const M=eclipse&&node===earth?0:node.meanAnomaly;
    const orbit=positionOnOrbit(M,node.eccentricity,node.semiMajor);
    node.orbit.rotation.y=orbit.angle;
    node.center.position.x=orbit.distance;
    node.spin.rotation.y=spinTime*node.day;
  }
  earth.axis.rotation.z=T.MathUtils.degToRad(tilt);
  earth.axis.rotation.y=-earth.orbit.rotation.y;
  earth.axis.rotation.order='YZX';
  sun.rotation.y=spinTime*.16;
  belt.rotation.y=orbitTime*.07;
  const moonAngle=eclipse?(mode==='solar'?Math.PI:0)+T.MathUtils.degToRad(eclipseOffset):orbitTime*1.35+1;
  lunarPlane.matrixAutoUpdate=false;
  lunarPlane.matrix.fromArray(eclipse?alignedLunarPlane:lunarInclination);
  lunarPlane.matrixWorldNeedsUpdate=true;
  const lunarRotation=rotate(T.MathUtils.radToDeg(moonAngle),[0,1,0]);
  moon.matrix.fromArray(flatten(mult(lunarRotation,lunarTranslation)));
  moon.matrixWorldNeedsUpdate=true;
  scene.updateMatrixWorld(true);
  for(const node of nodes)node.center.getWorldPosition(node.worldCenter);
  earth.center.getWorldPosition(earthCenter);moon.getWorldPosition(moonCenter);
  if(mode==='earth'||mode==='solar') pivot.copy(earthCenter);
  if(mode==='lunar') pivot.copy(moonCenter);
  if(mode==='system'){
    if(tracked)pivot.copy(tracked.worldCenter);
    else pivot.set(0,0,0);
  }
  if(tour){
    if(!paused){phase+=dt*.21;blend=Math.min(1,blend+dt*.65);}
    tempCam.position.copy(initialEye).applyAxisAngle(up,phase);
    tempCam.lookAt(0,0,0);
    targetAttitude.copy(tempCam.quaternion);
    attitude.copy(from).slerp(targetAttitude,blend*blend*(3-2*blend));
  }
  const w=view.clientWidth,h=view.clientHeight;
  const fov=37*Math.max(1,Math.min(1.4,1.1/(w/h)));
  eyeDirection.set(0,0,1).applyQuaternion(attitude).normalize();
  const focusRadius=tracked?.radius??(mode==='lunar'?MOON_RADIUS:earth.radius);
  const minimum=mode==='system'&&!tracked?5:focusRadius+.31;
  const isPerspective=projection==='perspective';
  const visibleDistance=isPerspective?clearCameraDistance(pivot,eyeDirection,distance,minimum,cameraSolids,.30):distance;
  const vertical=visibleDistance*Math.tan(T.MathUtils.degToRad(fov/2));
  if(w!==width||h!==height){renderer.setSize(w,h,false);width=w;height=h;}
  perspective.aspect=w/h;perspective.fov=fov;perspective.updateProjectionMatrix();
  Object.assign(ortho,{left:-vertical*w/h,right:vertical*w/h,top:vertical,bottom:-vertical});
  ortho.updateProjectionMatrix();
  const camera=isPerspective?perspective:ortho;
  // Moving the orthographic camera back does not change image scale.
  camera.position.copy(pivot).addScaledVector(eyeDirection,
    isPerspective?visibleDistance:orthographicEyeDistance);
  camera.quaternion.copy(attitude);camera.updateMatrixWorld();
  renderer.render(scene,camera);
  if(sunThumbnailSettled||sun.material.uniforms.textureReady.value)revealScene();
  for(const node of nodes){
    node.center.getWorldPosition(worldTag).project(camera);
    node.tag.hidden=mode!=='system'||Boolean(tracked)||worldTag.z>1||Math.abs(worldTag.x)>.95||Math.abs(worldTag.y)>.92;
    node.tag.style.left=(worldTag.x*.5+.5)*w+10+'px';
    node.tag.style.top=(.5-worldTag.y*.5)*h-15+'px';
  }
  const status=[projection==='perspective'?'透视投影':'正交投影',paused?'暂停':tour?'自动漫游':tracked?'跟踪 '+tracked.label:'手动观察'];
  if(decodedTextures+failedTextures<textureCount)status.push('纹理 '+(decodedTextures+failedTextures)+' / '+textureCount);
  else if(failedTextures)status.push(failedTextures+' 张纹理未加载');
  setHud(status);
  if(now>=nextMetrics){updateMetrics(eclipse);nextMetrics=now+100;}
  if(hint.textContent!==modeHints[mode]) hint.textContent=modeHints[mode];
  tourButton.setAttribute('aria-pressed',tour);pauseButton.setAttribute('aria-pressed',paused);
  requestAnimationFrame(animate);
}
requestAnimationFrame(animate);
