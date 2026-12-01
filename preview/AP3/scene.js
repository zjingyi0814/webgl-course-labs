import * as T from './vendor/three.module.min.js';
import {vertex,fragment} from './shaders.js?v=3';

export function courtyard(onAssetReady) {
  const scene=new T.Scene();
  scene.background=new T.Color('#182333');
  const textureLoader=new T.TextureLoader();
  function tile(file,srgb=true) {
    const ready={value:false};
    const texture=textureLoader.load('assets/'+file+'.jpg',()=>{
      ready.value=true;
      onAssetReady();
    });
    texture.colorSpace=srgb?T.SRGBColorSpace:T.NoColorSpace;
    texture.wrapS=texture.wrapT=T.RepeatWrapping;
    texture.anisotropy=8;
    return {texture,ready};
  }
  const stone=tile('stone'), normal=tile('normal',false), paving=tile('paving'), plaster=tile('plaster');
  const environmentReady={value:false};
  const env=new T.CubeTextureLoader().setPath('assets/').load(['px','nx','py','ny','pz','nz'].map(n=>n+'.jpg'),()=>{
    environmentReady.value=true;
    onAssetReady();
  });
  env.colorSpace=T.SRGBColorSpace;
  const global={
    lightDir:{value:new T.Vector3(-4,8,5).normalize()},
    pointPosition:{value:new T.Vector3(2.2,3.4,1.2)},
    components:{value:new T.Vector3(1,1,1)}, blinn:{value:false}, toon:{value:false},
    debugMode:{value:0}, directionalStrength:{value:1.12}, pointStrength:{value:2.8},
    soft:{value:true}, pointShadows:{value:true},shadowReady:{value:false}, environmentMap:{value:env},environmentReady,
    lightMatrix:{value:new T.Matrix4()},mapSize:{value:1024},bias:{value:.0015},
    pointFar:{value:24},shadowMap:{value:null},pointDepth:{value:null}
  };
  const objects=[], glass=[];
  function add(name,geometry,xyz,color,settings={}) {
    const {bitmap=false,mapped=false,reflectivity=0,opacity=1,pickable=true,sheen=.58,gloss=32}=settings;
    const surfaceMap=bitmap===true||!bitmap?stone:bitmap;
    const params={color,ambient:.28,specular:sheen,exponent:gloss,mapped};
    const u={...global,albedo:{value:new T.Color(color)},ambient:{value:params.ambient},specular:{value:params.specular},
      exponent:{value:params.exponent},textured:{value:Boolean(bitmap)},mapped:{value:mapped},
      bitmap:{value:surfaceMap.texture},bitmapReady:surfaceMap.ready,
      normalBitmap:{value:normal.texture},normalReady:normal.ready,
      reflectivity:{value:reflectivity},opacityValue:{value:opacity},selection:{value:0}};
    const mesh=new T.Mesh(geometry,new T.ShaderMaterial({
      uniforms:u,vertexShader:vertex,fragmentShader:fragment,transparent:opacity<1,depthWrite:opacity===1,
      side:opacity<1?T.DoubleSide:T.FrontSide
    }));
    mesh.position.set(...xyz);
    mesh.userData={name,params,u};
    scene.add(mesh);
    if(pickable)objects.push(mesh);
    if(opacity<1)glass.push(mesh);
    return mesh;
  }
  const box=(w,h,d)=>new T.BoxGeometry(w,h,d);
  const chamfer=(w,h,d,b=.07)=>{
    const profile=new T.Shape();
    profile.moveTo(-w/2+b,-d/2+b);
    profile.lineTo(w/2-b,-d/2+b);
    profile.lineTo(w/2-b,d/2-b);
    profile.lineTo(-w/2+b,d/2-b);
    profile.closePath();
    const mesh=new T.ExtrudeGeometry(profile,{depth:h-2*b,bevelEnabled:true,bevelSize:b,bevelThickness:b,bevelSegments:2,steps:1});
    mesh.rotateX(-Math.PI/2);
    mesh.translate(0,-h/2+b,0);
    return mesh;
  };
  const floor=new T.PlaneGeometry(15.8,11.5);
  const uv=floor.attributes.uv;
  for(let i=0;i<uv.count;i++)uv.setXY(i,uv.getX(i)*3,uv.getY(i)*2.15);
  add('展台底座',chamfer(16.12,.34,11.80),[0,-.205,0],'#263343',{pickable:false});
  add('铺装地面',floor,[0,0,0],'#c3ccd5',{bitmap:paving,pickable:false,sheen:.22,gloss:16}).rotation.x=-Math.PI/2;
  add('后方围墙',box(15.78,3.0,.32),[0,1.50,-5.57],'#a6aab2',{bitmap:plaster,pickable:false,sheen:.18});
  add('侧面围墙',box(.31,2.28,8.3),[-7.72,1.14,-1.50],'#7c8795',{bitmap:plaster,pickable:false,sheen:.2});
  add('围墙压顶',chamfer(15.85,.13,.52,.037),[0,3.03,-5.57],'#465362',{pickable:false});
  add('墙脚线',box(15.64,.15,.039),[0,.19,-5.39],'#485560',{pickable:false});
  for(let i=0;i<11;i++){
    const x=-6.69+i*1.34;
    add('围墙竖格',box(.14,2.39,.17),[x,1.42,-5.35],'#8a7568',{pickable:false});
  }
  const platforms=[
    [-3.65,.34,-1.85,2.55],[-.85,.36,-1.85,2.55],[2.15,.48,-1.85,2.65],
    [-2.7,.26,1.48,2.45],[.30,.27,1.66,2.25],[3.14,.38,1.55,2.45]
  ];
  for(const [x,y,z,w] of platforms){
    add('基座',chamfer(w,2*y,w*.71),[x,y,z],'#485665',{pickable:false,sheen:.31});
    add('基座台面',chamfer(w+.05,.13,w*.73,.035),[x,2*y,z],'#bab9b2',{pickable:false,sheen:.32});
    add('铭牌边条',box(w*.32,.052,.019),[x,2*y-.19,z+w*.36],'#b3966e',{pickable:false,sheen:.4});
  }
  const cubeA=add('砖块 A · 普通纹理',box(1.47,1.47,1.47),[-3.65,1.49,-1.85],'#dfaa7f',{bitmap:true});
  const cubeB=add('砖块 B · 法线贴图',box(1.47,1.47,1.47),[-.85,1.54,-1.85],'#dfaa7f',{bitmap:true,mapped:true});
  cubeA.rotation.y=cubeB.rotation.y=.29;
  const sphere=(r)=>new T.SphereGeometry(r,64,36);
  add('镜面钢球',sphere(.83),[2.15,1.86,-1.85],'#303e54',{reflectivity:.94,sheen:.68,gloss:80});
  add('红铜陶瓷环',new T.TorusGeometry(.55,.22,40,76),[-2.7,1.34,1.48],'#b9724f',{sheen:.73,gloss:49}).rotation.set(.1,.25,-.28);
  add('青色玻璃体',new T.IcosahedronGeometry(.80,0),[.30,1.38,1.66],'#7fbab7',{opacity:.40,reflectivity:.38,sheen:.45,gloss:64}).rotation.y=.5;
  add('深蓝釉陶瓷壶',new T.LatheGeometry([
    [0,0],[.39,0],[.53,.18],[.59,.46],[.57,.74],[.46,1.0],[.26,1.22],[.25,1.40],
    [.31,1.40],[.32,1.47],[.21,1.47],[.19,1.36],[.18,1.17],[0,1.06]
  ].map(([x,y])=>new T.Vector2(x,y)),64),[3.14,.83,1.55],'#5484b7',{sheen:.74,gloss:70});
  const lamp=new T.Mesh(sphere(.084),new T.MeshBasicMaterial({color:0xffcd8d}));
  lamp.position.copy(global.pointPosition.value);
  scene.add(lamp);
  for(const x of [-5.95,5.75]){
    add('建筑立柱底座',chamfer(.98,.21,.87,.06),[x,.105,-4.21],'#657480',{pickable:false});
    add('建筑立柱',chamfer(.43,2.15,.43,.045),[x,1.28,-4.21],'#a49c8f',{pickable:false});
  }
  return {scene,objects,glass,global,lamp};
}
