import * as T from './vendor/three.module.min.js';
import {studio} from './scene.js?v=6';
import {pointVertex,pointFragment,depthFragment} from './shaders.js?v=5';
import {createPicker} from './picking.js';
import {view,hint,section,note,button,select,range,check,control,setHud,setMetrics,enableTabs,revealScene} from './ui.js?v=2';

const renderer=new T.WebGLRenderer({antialias:true});
renderer.setPixelRatio(Math.min(devicePixelRatio,1.5));
view.prepend(renderer.domElement);
const {scene,objects,glass,global,lamp,probes}=studio(renderer,()=>{captureDirty=true;requestDraw();});
const depthCamera=new T.OrthographicCamera(-9,9,9,-9,.2,35);
const depthMaterial=new T.MeshDepthMaterial({side:T.DoubleSide});
const cubeTarget=new T.WebGLCubeRenderTarget(384,{type:T.HalfFloatType,magFilter:T.NearestFilter,minFilter:T.NearestFilter});
const cubeCamera=new T.CubeCamera(.1,global.pointFar.value,cubeTarget);
global.pointDepth.value=cubeTarget.texture;
const cubeMaterial=new T.ShaderMaterial({vertexShader:pointVertex,fragmentShader:pointFragment,
  uniforms:{pointPosition:global.pointPosition,pointFar:global.pointFar},side:T.DoubleSide});
const shadowBackground=new T.Color(1,1,1);
const lightTarget=new T.Vector3(0,.5,0);
const depthPreview=new T.Scene();
const depthPreviewCamera=new T.Camera();
const depthPreviewMaterial=new T.ShaderMaterial({
  uniforms:{depthMap:global.shadowMap,viewportSize:{value:new T.Vector2()}},
  vertexShader:'varying vec2 coords; void main(){ coords=uv; gl_Position=vec4(position.xy,0.,1.); }',
  fragmentShader:depthFragment,depthTest:false,depthWrite:false
});
const depthQuad=new T.Mesh(new T.PlaneGeometry(2,2),depthPreviewMaterial);
depthQuad.frustumCulled=false;
depthPreview.add(depthQuad);
const legend=document.createElement('aside');
legend.className='legend';
legend.innerHTML='<p>光源空间深度</p><div></div><span>0.18 ─── 0.75</span>';
legend.hidden=true;
view.append(legend);
let showLamp=false;
let depthTarget, shadowDirty=true, shadowSpan=8.4, shadowFar=35;
function resolution(size){
  depthTarget?.dispose();
  depthTarget=new T.WebGLRenderTarget(size,size,{minFilter:T.NearestFilter,magFilter:T.NearestFilter});
  depthTarget.depthTexture=new T.DepthTexture(size,size,T.UnsignedIntType);
  global.shadowMap.value=depthTarget.depthTexture;
  global.mapSize.value=size;
  shadowDirty=true;
}
resolution(1024);
function buildShadows(){
  const priorBackground=scene.background;
  scene.background=shadowBackground;
  scene.overrideMaterial=depthMaterial;
  const glassVisibility=glass.map(mesh=>mesh.visible);
  for(const mesh of glass)mesh.visible=false;
  lamp.visible=false;
  depthCamera.position.copy(global.lightDir.value).multiplyScalar(16).add(lightTarget);
  depthCamera.lookAt(lightTarget);
  Object.assign(depthCamera,{left:-shadowSpan,right:shadowSpan,top:shadowSpan,bottom:-shadowSpan,far:shadowFar});
  depthCamera.updateProjectionMatrix();
  depthCamera.updateMatrixWorld();
  global.lightMatrix.value.multiplyMatrices(depthCamera.projectionMatrix,depthCamera.matrixWorldInverse);
  renderer.setRenderTarget(depthTarget);
  renderer.render(scene,depthCamera);
  renderer.setRenderTarget(null);
  if(global.pointShadows.value){
    scene.overrideMaterial=cubeMaterial;
    cubeCamera.position.copy(global.pointPosition.value);
    cubeCamera.update(renderer,scene);
  }
  scene.overrideMaterial=null;
  scene.background=priorBackground;
  glass.forEach((mesh,i)=>mesh.visible=glassVisibility[i]);
  lamp.visible=showLamp && global.pointStrength.value>0.;
  shadowDirty=false;
  global.shadowReady.value=true;
}

// Capture the nearby exhibits for the polished steel and thick glass.
const localProbes=probes.map(mesh=>{
  const target=new T.WebGLCubeRenderTarget(192,{type:T.HalfFloatType});
  const camera=new T.CubeCamera(.035,75,target);
  camera.position.copy(mesh.position);
  if(glass.includes(mesh))camera.position.y+=.54;
  mesh.userData.u.localEnvironment.value=target.texture;
  return {mesh,camera};
});
let captureDirty=true;
function captureStudio(){
  const modes=localProbes.map(({mesh})=>mesh.visible);
  // Keep the two captures independent of capture order and previous frames.
  for(const {mesh} of localProbes){
    mesh.userData.u.probeReady.value=false;
    mesh.userData.u.localEnvironment.value=global.environmentMap.value;
  }
  for(const [i,{mesh,camera}] of localProbes.entries()){
    if(!modes[i])continue;
    mesh.visible=false;
    camera.update(renderer,scene);
    mesh.visible=true;
  }
  for(const {mesh,camera} of localProbes){
    mesh.userData.u.localEnvironment.value=camera.renderTarget.texture;
    mesh.userData.u.probeReady.value=true;
  }
  captureDirty=false;
}

const camera=new T.PerspectiveCamera(36,1,.1,80), target=new T.Vector3(.13,1.50,0);
const pick=createPicker();
const defaultCamera={theta:.025,elevation:.29,distance:13.0};
let {theta,elevation,distance}=defaultCamera;
let compare='none', diagnostic='surface', active=objects[0], highlighted=false;
const component=global.components.value;
let azimuth=-64, altitude=34;
const beam=document.querySelector('#beam');
const bearing=document.querySelector('#bearing');
function orientLight() {
  const a=T.MathUtils.degToRad(azimuth), h=T.MathUtils.degToRad(altitude);
  global.lightDir.value.set(Math.sin(a)*Math.cos(h),Math.sin(h),Math.cos(a)*Math.cos(h));
  shadowDirty=true;
  requestDraw();
}
const renderState={width:0,height:0,queued:false,shadowPassEnabled:false,firstFrame:false};
const diagnosticLabels={surface:'Phong',normals:'世界空间法线',visibility:'阴影遮挡分布',uv:'UV 棋盘',depth:'方向光深度附件'};
function compareFov(aspect){
  // Keep both copies of the exhibits in frame on narrow viewports.
  return T.MathUtils.radToDeg(2*Math.atan(Math.max(.272,.405/aspect)));
}
function draw(){
  renderState.queued=false;
  const w=view.clientWidth,h=view.clientHeight;
  if(w!==renderState.width||h!==renderState.height) {
    renderer.setSize(w,h,false);renderState.width=w;renderState.height=h;
  }
  camera.position.set(distance*Math.cos(elevation)*Math.sin(theta),distance*Math.sin(elevation),
    distance*Math.cos(elevation)*Math.cos(theta)).add(target);
  camera.lookAt(target);
  if(shadowDirty&&(renderState.shadowPassEnabled||diagnostic==='depth')){
    buildShadows();
    captureDirty=true;
  }
  global.blinn.value=global.toon.value=false;
  if(captureDirty && diagnostic==='surface' && global.shadowReady.value && (component.z>0 || component.y>0))
    captureStudio();
  const showDepth=diagnostic==='depth';
  if(showDepth){
    depthPreviewMaterial.uniforms.viewportSize.value.set(w,h);
    renderer.render(depthPreview,depthPreviewCamera);
  } else if(compare==='none'){
    camera.aspect=w/h;camera.fov=compareFov(camera.aspect);camera.updateProjectionMatrix();
    renderer.render(scene,camera);
  } else {
    const half=Math.floor(w/2);
    camera.aspect=half/h;
    camera.fov=compareFov(camera.aspect);camera.updateProjectionMatrix();
    renderer.setScissorTest(true);
    renderer.setViewport(0,0,half,h);renderer.setScissor(0,0,half,h);
    renderer.render(scene,camera);
    global.blinn.value=compare==='blinn';
    global.toon.value=compare==='toon';
    renderer.setViewport(half,0,w-half,h);renderer.setScissor(half,0,w-half,h);
    renderer.render(scene,camera);
    renderer.setScissorTest(false);
    renderer.setViewport(0,0,w,h);
    camera.fov=36;
  }
  legend.hidden=!showDepth;
  beam.hidden=diagnostic!=='surface'||compare!=='none';
  const relative=T.MathUtils.degToRad(azimuth)-theta;
  const dx=-Math.sin(relative)*Math.cos(T.MathUtils.degToRad(altitude)), dy=Math.sin(T.MathUtils.degToRad(altitude))*Math.cos(elevation)-
    Math.cos(T.MathUtils.degToRad(altitude))*Math.cos(relative)*Math.sin(elevation);
  beam.style.setProperty('--beam-angle',Math.atan2(dy,dx)+'rad');
  bearing.textContent=azimuth+'° / '+altitude+'°';
  if(!renderState.firstFrame){
    renderState.firstFrame=true;
    revealScene();
    requestAnimationFrame(()=>requestAnimationFrame(()=>{
      const enableShadows=()=>{
        renderState.shadowPassEnabled=true;
        requestDraw();
      };
      if('requestIdleCallback' in window)window.requestIdleCallback(enableShadows,{timeout:240});
      else enableShadows();
    }));
  }
  const hintText=showDepth?'第一遍渲染写入的实际深度纹理 · 伪彩映射':
    highlighted?'已选中 '+active.userData.name+' · 当前调节仅作用于此物体':initialHint;
  if(hint.textContent!==hintText)hint.textContent=hintText;
  const terms=['环境光','漫反射','镜面反射'].filter((_,i)=>component.getComponent(i)>0.);
  const surfaceLabel=terms.length===3?'完整光照':terms.length?terms.join(' + '):'光照分量已关闭';
  setHud(compare==='none'?[diagnostic==='surface'?surfaceLabel:diagnosticLabels[diagnostic]]:['Phong',compare==='blinn'?'Blinn–Phong':'卡通着色'],compare!=='none');
  setMetrics([['光照分量',String(component.x+component.y+component.z)+' / 3'],
    ['方向深度图',global.mapSize.value+' × '+global.mapSize.value],['主光仰角',altitude+'°'],
    ['点光深度图',global.pointShadows.value?'6 × 384²':'关闭']]);
}
function requestDraw(){
  if(!renderState.queued){renderState.queued=true;requestAnimationFrame(draw);}
}
new ResizeObserver(requestDraw).observe(view);

section('光照分量');
const channels=['环境光','漫反射','镜面反射'].map((label,i)=>check(label,true,v=>{
  component.setComponent(i,Number(v));captureDirty=true;requestDraw();
}));
const presets=[];
function preset(index){
  captureDirty=true;
  channels.forEach(({set},i)=>{
    const enabled=index===3||index===i;
    set(enabled);component.setComponent(i,Number(enabled));
  });
  presets.forEach((item,i)=>item.setAttribute('aria-pressed',String(i===index)));
  requestDraw();
}
['只看环境','只看漫反射','只看镜面','全部开启'].forEach((label,i)=>presets.push(button(label,()=>preset(i))));
const comparisonControl=select('对比模式',[['none','单视图'],['blinn','Phong / Blinn–Phong'],['toon','Phong / 卡通']],v=>{
  compare=v;
  if(v!=='none'){diagnostic='surface'; diagnosticControl.value='surface';global.debugMode.value=0;}
  requestDraw();
});
const diagnosticControl=select('诊断视图',Object.entries(diagnosticLabels),v=>{
  diagnostic=v;
  compare='none';
  comparisonControl.value='none';
  global.debugMode.value={normals:1,visibility:2,uv:3}[v]??0;
  requestDraw();
});
note('降低主光仰角可拉长投影。拖动方位，观察瓶肩的高光与台面投影如何移动。');
range('主光方位（°）',azimuth,-180,180,1,v=>{azimuth=v;orientLight();});
range('主光仰角（°）',altitude,12,80,1,v=>{altitude=v;orientLight();});
range('方向光强度',global.directionalStrength.value,0,2.2,.01,v=>{global.directionalStrength.value=v;captureDirty=true;requestDraw();});
range('点光强度',global.pointStrength.value,0,6,.1,v=>{global.pointStrength.value=v;captureDirty=true;lamp.visible=showLamp&&v>0;requestDraw();});
button('复位相机',()=>{({theta,elevation,distance}=defaultCamera);requestDraw();});
section('物体材质');
function update(key,v){
  captureDirty=true;
  const {params,u}=active.userData;
  params[key]=v;
  if(key==='color')u.albedo.value.set(v);
  else u[key].value=v;
  requestDraw();
}
const selectObject=select('物体',objects.map((mesh,i)=>[i,mesh.userData.name]),i=>choose(objects[i]));
const controls={
  color:control('漫反射颜色','color',active.userData.params.color,v=>update('color',v)),
  ambient:range('环境强度',active.userData.params.ambient,0,1.5,.01,v=>update('ambient',v)),
  specular:range('镜面强度',active.userData.params.specular,0,2,.01,v=>update('specular',v)),
  exponent:range('高光指数',active.userData.params.exponent,1,160,1,v=>update('exponent',v)),
  mapped:check('使用法线贴图',false,v=>update('mapped',v))
};
function choose(mesh){
  active.userData.u.selection.value=0;
  active=mesh;highlighted=true;active.userData.u.selection.value=1;
  selectObject.value=objects.indexOf(mesh);
  for(const [key,{set}] of Object.entries(controls))set(mesh.userData.params[key]);
  showSection(1);
  hint.textContent='已选中 '+mesh.userData.name+' · 当前调节仅作用于此物体';
  requestDraw();
}
section('阴影采样');
select('方向阴影尺寸',[[256,'256²'],[512,'512²'],[1024,'1024²'],[2048,'2048²']],v=>{resolution(Number(v));requestDraw();}).value='1024';
range('阴影相机范围',8.4,3,18,.1,v=>{shadowSpan=v;shadowDirty=true;requestDraw();});
range('阴影相机远面',35,8,48,.5,v=>{shadowFar=v;shadowDirty=true;requestDraw();});
range('深度偏移',.0015,0,.025,.0005,v=>{global.bias.value=v;captureDirty=true;requestDraw();});
check('方向光 PCF',true,v=>{global.soft.value=v;captureDirty=true;requestDraw();});
check('点光源阴影',true,v=>{global.pointShadows.value=v;shadowDirty=true;requestDraw();});
check('标出点光位置',false,v=>{showLamp=v;lamp.visible=v&&global.pointStrength.value>0;requestDraw();});
range('点光水平位置',3.6,-6,6,.1,v=>{
  global.pointPosition.value.x=v;lamp.position.x=v;shadowDirty=true;requestDraw();
});
check('显示透明玻璃',true,v=>{
  for(const mesh of glass)mesh.visible=v;
  captureDirty=true;
  requestDraw();
});
note('遮挡视图以红色指示方向光遮挡，蓝色指示点光遮挡；紫色代表叠加。');
const showSection=enableTabs(['光照','材质','阴影']);
presets[3].setAttribute('aria-pressed','true');
function syncPresets(){
  const states=[component.x,component.y,component.z];
  const sum=states.reduce((a,b)=>a+b,0);
  presets.forEach((item,i)=>item.setAttribute('aria-pressed',String(i===3?sum===3:sum===1&&states[i]===1)));
}
channels.forEach(({input})=>input.addEventListener('input',syncPresets));
const mouse=renderer.domElement;
let drag;
mouse.addEventListener('pointerdown',e=>{
  if(e.button!==0||drag)return;
  drag={id:e.pointerId,x:e.clientX,y:e.clientY,travel:0};
  mouse.setPointerCapture(e.pointerId);
});
mouse.addEventListener('pointermove',e=>{
  if(drag?.id!==e.pointerId)return;
  const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
  drag.travel+=Math.hypot(dx,dy);
  drag.x=e.clientX;drag.y=e.clientY;
  if(drag.travel>4){
    theta-=dx*.007;elevation=T.MathUtils.clamp(elevation+dy*.006,.06,1.44);requestDraw();
  }
});
mouse.addEventListener('pointerup',e=>{
  if(drag?.id!==e.pointerId || drag.travel>4 || diagnostic==='depth')return;
  const r=mouse.getBoundingClientRect(), x=e.clientX-r.left;
  let local=x/r.width;
  if(compare!=='none'){
    const half=Math.floor(r.width/2);
    local=x<half?x/half:(x-half)/(r.width-half);
    camera.fov=compareFov(camera.aspect);camera.updateProjectionMatrix();
  }
  camera.updateMatrixWorld();
  const mesh=pick(camera,2*local-1,1-2*(e.clientY-r.top)/r.height,scene.children);
  camera.fov=36;
  if(objects.includes(mesh))choose(mesh);
  else if(highlighted){active.userData.u.selection.value=0;highlighted=false;hint.textContent=initialHint;requestDraw();}
});
mouse.addEventListener('lostpointercapture',()=>drag=undefined);
mouse.addEventListener('wheel',e=>{
  e.preventDefault();distance=T.MathUtils.clamp(distance*Math.exp(e.deltaY*.001),6,32);requestDraw();
},{passive:false});
const initialHint='单击选材质 · 拖拽旋转 · 滚轮缩放';
renderer.domElement.addEventListener('webglcontextrestored',()=>{
  shadowDirty=true;
  captureDirty=true;
  requestDraw();
});
orientLight();
hint.textContent=initialHint;
requestDraw();
