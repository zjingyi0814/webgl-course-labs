import * as T from './vendor/three.module.js';
import {planets,SUN_RADIUS,MOON_RADIUS,MOON_DISTANCE,MOON_INCLINATION} from './bodies.js';
import {trackball} from './trackball.js';
import {view,hud,hint,section,button,select,range,check} from './ui.js';

const renderer = new T.WebGLRenderer({antialias:true});
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.6));
view.prepend(renderer.domElement);
const scene = new T.Scene();
scene.background = new T.Color('#050914');
const perspective = new T.PerspectiveCamera(37,.9,.05,250);
const ortho = new T.OrthographicCamera(-1,1,1,-1,.05,250);
const pivot = new T.Vector3(), attitude = new T.Quaternion();
const initialEye = new T.Vector3(0,.68,1).normalize();
const up = new T.Vector3(0,1,0);
let projection = 'perspective', mode = 'system', tour = true, paused = false;
let revolution = 1, rotation = 1, tilt = 23.5, orbitTime = 0, spinTime = 0;
let distance = 93, phase = -.32, last = 0, blend = 1;
const from = new T.Quaternion();
const sphere = new T.SphereGeometry(1,56,36);
const load = new T.TextureLoader();
const earthCenter = new T.Vector3(), moonCenter = new T.Vector3();
let width=0,height=0;

function bodyTexture(name) {
  const map = load.load('assets/' + name + '.jpg');
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = renderer.capabilities.getMaxAnisotropy();
  return map;
}
function surface(name,radius,blocker,blockRadius,emission = false) {
  const mesh = new T.Mesh(sphere, new T.ShaderMaterial({
    uniforms:{surfaceMap:{value:bodyTexture(name)},blocker:{value:blocker},blockRadius:{value:blockRadius},emission:{value:emission}},
    vertexShader:`
      varying vec2 coords; varying vec3 world; varying vec3 normalWorld;
      void main(){
        coords=uv; world=(modelMatrix*vec4(position,1.)).xyz;
        normalWorld=mat3(modelMatrix)*normal;
        gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
      }`,
    fragmentShader:`
      uniform sampler2D surfaceMap; uniform vec3 blocker; uniform float blockRadius; uniform bool emission;
      varying vec2 coords; varying vec3 world; varying vec3 normalWorld;
      void main(){
        vec3 albedo=texture2D(surfaceMap,coords).rgb;
        vec3 light=normalize(-world);
        vec3 delta=blocker-world;
        float along=dot(delta,light);
        float separation=length(delta-along*light);
        float spread=along*.75/max(length(world),1.);
        float shadow=1.;
        if(blockRadius>0. && along>0. && along<length(world)) {
          shadow=smoothstep(max(0.,blockRadius-spread),blockRadius+spread,separation);
          shadow=max(shadow,clamp(1.-pow(blockRadius/max(spread,.001),2.),0.,1.));
        }
        float diffuse=max(0.,dot(normalize(normalWorld),light));
        gl_FragColor=vec4(albedo*(emission?1.34:.060+1.28*diffuse*shadow),1.);
        #include <colorspace_fragment>
      }`
  }));
  mesh.scale.setScalar(radius);
  return mesh;
}
function circle(radius,color) {
  const points = Array.from({length:200},(_,i) => {
    const angle = i*Math.PI/100;
    return new T.Vector3(radius*Math.cos(angle),0,radius*Math.sin(angle));
  });
  return new T.LineLoop(new T.BufferGeometry().setFromPoints(points),new T.LineBasicMaterial({color,transparent:true,opacity:.38}));
}
let seed = 8621;
const random = () => ((seed = Math.imul(1664525,seed)+1013904223|0)>>>0)/4294967296;
const stars = [], debris = [], colors = [];
for(let i=0;i<6200;i++){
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
points(stars,{color:0x95a8c9,size:1.35,sizeAttenuation:false,transparent:true,opacity:.65});
const belt = points(debris,{size:1.5,sizeAttenuation:false,vertexColors:true});
belt.geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3));
const lines = new T.Group();
scene.add(lines);
const sun = surface('sun',SUN_RADIUS,new T.Vector3(),0,true);
scene.add(sun);
const nodes = planets.map(([label,name,radius,rad,year,day,color],i) => {
  const orbit = new T.Group(), center = new T.Group(), axis = new T.Group(), spin = new T.Group();
  scene.add(orbit);
  orbit.add(center); center.position.x = rad;
  center.add(axis); axis.add(spin);
  const mesh = surface(name,radius,moonCenter,name==='earth'?MOON_RADIUS:0);
  spin.add(mesh);
  const line = circle(rad,color);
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
  tag.style.cssText='position:absolute;color:'+color+';font-size:12px;pointer-events:none;text-shadow:0 1px 4px black;white-space:nowrap';
  view.append(tag);
  return {name,orbit,center,axis,spin,year,day,offset:[.4,2.4,.98,4.4,3.5,5.8,1.8,.25][i],tag};
});
const earth = nodes[2];
const earthAxis = new T.Line(new T.BufferGeometry().setFromPoints([new T.Vector3(0,-1,0),new T.Vector3(0,1,0)]),new T.LineBasicMaterial({color:0x7fe5ff}));
earth.axis.add(earthAxis);
const lunarPlane = new T.Group(), moon = new T.Group();
earth.center.add(lunarPlane); lunarPlane.add(moon);
moon.matrixAutoUpdate = false;
const lunarLine = circle(MOON_DISTANCE,'#b8bebf');
lunarPlane.add(lunarLine);
moon.add(surface('moon',MOON_RADIUS,earthCenter,planets[2][2]));
const rotX = new T.Matrix4(), rotY = new T.Matrix4(), translation = new T.Matrix4();
const worldTag = new T.Vector3(), targetAttitude = new T.Quaternion();
const tempCam = new T.PerspectiveCamera();

section('视角与漫游');
const projectionSelect = select('投影',[['perspective','透视'],['orthographic','正交']],v => projection=v);
const tourButton = button('切换自动漫游', () => {
  if (mode!=='system') setMode('system');
  else if(tour) tour=false;
  else resume();
});
const pauseButton = button('暂停 / 继续',() => paused=!paused);
button('复位',() => setMode('system'));
section('天体运动');
range('公转速度',1,0,6,.05,v => revolution=v);
range('自转速度',1,0,6,.05,v => rotation=v);
range('地轴倾角',23.5,0,90,.1,v => tilt=v);
check('显示轨道线',true,v => {lines.visible=v;lunarLine.visible=v;});
section('食现象');
const modeSelect = select('演示视点',[['system','太阳系全景'],['earth','地月局部'],['solar','日食 · 地球受影'],['lunar','月食 · 月球受影']],setMode);
function resume(){
  from.copy(attitude); blend=0; tour=true;
}
function setMode(value){
  mode=value; modeSelect.value=value; distance=value==='system'?93:value==='earth'?9:6.3;
  if(value==='system'){pivot.set(0,0,0);phase=-.32;resume();}
  else {tour=false;tempCam.position.set(...(value==='solar'?[-3,2.1,2.3]:value==='lunar'?[-3,1.65,2.3]:[2,2.4,4.5]));
    tempCam.lookAt(0,0,0); attitude.copy(tempCam.quaternion);}
}
document.addEventListener('keydown',e=>{
  if(e.repeat || /INPUT|SELECT|BUTTON/.test(e.target.tagName)) return;
  if(e.code==='Space'){e.preventDefault();paused=!paused;}
  if(e.code==='KeyO'){projection=projection==='perspective'?'orthographic':'perspective';projectionSelect.value=projection;}
});
trackball(renderer.domElement,()=>{tour=false;},q=>attitude.multiply(q).normalize());
renderer.domElement.addEventListener('wheel',e=>{
  e.preventDefault(); distance=T.MathUtils.clamp(distance*Math.exp(e.deltaY*.001),2.8,135);
},{passive:false});
const modeHints={
  system:'拖拽轨迹球 · 滚轮缩放 · O 切换投影 · 空格暂停',
  earth:'青线标示地轴。月球轨道倾角为 5.14°。',
  solar:'太阳 → 月球 → 地球。月球遮挡部分太阳光，地表出现半影。尺寸和距离经过示意缩放。',
  lunar:'太阳 → 地球 → 月球。地球遮挡射向月球的直射光，月面变暗。尺寸和距离经过示意缩放。'
};
function animate(now){
  const dt=Math.min(last?(now-last)/1000:0,.05);last=now;
  if(!paused){orbitTime+=dt*revolution;spinTime+=dt*rotation;}
  const eclipse=mode==='solar'||mode==='lunar';
  for(const node of nodes){
    node.orbit.rotation.y=eclipse&&node===earth?0:node.offset+orbitTime*node.year;
    node.spin.rotation.y=spinTime*node.day;
  }
  earth.axis.rotation.z=T.MathUtils.degToRad(tilt);
  earth.axis.rotation.y=-earth.orbit.rotation.y;
  earth.axis.rotation.order='YZX';
  sun.rotation.y=spinTime*.16;
  belt.rotation.y=orbitTime*.07;
  const moonAngle=mode==='solar'?Math.PI:mode==='lunar'?0:orbitTime*1.35+1;
  rotX.makeRotationX(eclipse?0:T.MathUtils.degToRad(MOON_INCLINATION));
  rotY.makeRotationY(moonAngle);
  translation.makeTranslation(MOON_DISTANCE,0,0);
  lunarPlane.matrixAutoUpdate=false;
  lunarPlane.matrix.copy(rotX);
  lunarPlane.matrixWorldNeedsUpdate=true;
  moon.matrix.copy(rotY).multiply(translation);
  moon.matrixWorldNeedsUpdate=true;
  scene.updateMatrixWorld(true);
  earth.center.getWorldPosition(earthCenter);moon.getWorldPosition(moonCenter);
  if(mode==='earth'||mode==='solar') pivot.copy(earthCenter);
  if(mode==='lunar') pivot.copy(moonCenter);
  if(tour){
    if(!paused){phase+=dt*.21;blend=Math.min(1,blend+dt*.65);}
    tempCam.position.copy(initialEye).applyAxisAngle(up,phase);
    tempCam.lookAt(0,0,0);
    targetAttitude.copy(tempCam.quaternion);
    attitude.copy(from).slerp(targetAttitude,blend*blend*(3-2*blend));
  }
  const w=view.clientWidth,h=view.clientHeight, vertical=distance*Math.tan(T.MathUtils.degToRad(37/2));
  if(w!==width||h!==height){renderer.setSize(w,h,false);width=w;height=h;}
  perspective.aspect=w/h;perspective.updateProjectionMatrix();
  Object.assign(ortho,{left:-vertical*w/h,right:vertical*w/h,top:vertical,bottom:-vertical});
  ortho.updateProjectionMatrix();
  const camera=projection==='perspective'?perspective:ortho;
  camera.position.set(0,0,distance).applyQuaternion(attitude).add(pivot);
  camera.quaternion.copy(attitude);camera.updateMatrixWorld();
  renderer.render(scene,camera);
  for(const node of nodes){
    node.center.getWorldPosition(worldTag).project(camera);
    node.tag.hidden=mode!=='system'||worldTag.z>1||Math.abs(worldTag.x)>.95||Math.abs(worldTag.y)>.92;
    node.tag.style.left=(worldTag.x*.5+.5)*w+11+'px';
    node.tag.style.top=(.5-worldTag.y*.5)*h-20+'px';
  }
  hud.textContent=(projection==='perspective'?'透视投影':'正交投影')+'　/　'+(paused?'暂停':tour?'自动漫游':'手动观察');
  if(hint.textContent!==modeHints[mode]) hint.textContent=modeHints[mode];
  tourButton.setAttribute('aria-pressed',tour);pauseButton.setAttribute('aria-pressed',paused);
  requestAnimationFrame(animate);
}
requestAnimationFrame(animate);
