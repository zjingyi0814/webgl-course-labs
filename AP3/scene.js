import * as T from './vendor/three.module.min.js';
import {vertex,fragment} from './shaders.js?v=5';

export function studio(onAssetReady) {
  const scene=new T.Scene();
  scene.background=new T.Color('#4d4945');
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
    lightDir:{value:new T.Vector3()},
    pointPosition:{value:new T.Vector3(3.6,4.1,2.7)},
    components:{value:new T.Vector3(1,1,1)}, blinn:{value:false}, toon:{value:false},
    debugMode:{value:0}, directionalStrength:{value:1.8}, pointStrength:{value:1.6},
    soft:{value:true}, pointShadows:{value:true},shadowReady:{value:false}, environmentMap:{value:env},environmentReady,
    lightMatrix:{value:new T.Matrix4()},mapSize:{value:1024},bias:{value:.0015},
    pointFar:{value:24},shadowMap:{value:null},pointDepth:{value:null}
  };
  const objects=[], glass=[], probes=[];
  function add(name,geometry,xyz,color,settings={}) {
    const {bitmap=false,mapped=false,reflectivity=0,opacity=1,pickable=true,sheen=.58,gloss=32,ground=false,probe=false,brushed=false}=settings;
    const surfaceMap=bitmap===true||!bitmap?stone:bitmap;
    const params={color,ambient:.19,specular:sheen,exponent:gloss,mapped};
    const u={...global,albedo:{value:new T.Color(color)},ambient:{value:params.ambient},specular:{value:params.specular},
      exponent:{value:params.exponent},textured:{value:Boolean(bitmap)},mapped:{value:mapped},
      bitmap:{value:surfaceMap.texture},bitmapReady:surfaceMap.ready,
      normalBitmap:{value:normal.texture},normalReady:normal.ready,
      probeReady:{value:false},localEnvironment:{value:env},brushed:{value:brushed},studioFloor:{value:ground},reflectivity:{value:reflectivity},opacityValue:{value:opacity},selection:{value:0}};
    const mesh=new T.Mesh(geometry,new T.ShaderMaterial({
      uniforms:u,vertexShader:vertex,fragmentShader:fragment,transparent:opacity<1,depthWrite:opacity===1,
      side:opacity<1?T.DoubleSide:T.FrontSide
    }));
    mesh.position.set(...xyz);
    mesh.userData={name,params,u};
    scene.add(mesh);
    if(probe)probes.push(mesh);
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
  const ground = new T.PlaneGeometry(140, 140);
  const floorUV = ground.attributes.uv;
  for (let i=0; i<floorUV.count; i++)
    floorUV.setXY(i, floorUV.getX(i)*22, floorUV.getY(i)*22);
  add('摄影棚地面',ground,[0,0,0],'#a29c92',
    {bitmap:paving,ground:true,pickable:false,sheen:.015,gloss:12}).rotation.x=-Math.PI/2;

  const baseMaterial={pickable:false,bitmap:plaster,sheen:.045,gloss:22};
  function plinth(w,h,d,x,z,tint) {
    return add('矿物展台',chamfer(w,h,d,.025),[x,h/2,z],tint,baseMaterial);
  }
  plinth(3.28,.61,1.75,-2.68,-.45,'#cec5b5');
  plinth(2.66,1.1,2.12,.18,-1.18,'#bcb0a0');
  plinth(2.28,.42,2.10,2.65,-.06,'#cec5b5');

  const sample = {bitmap:true,sheen:.13,gloss:24};
  const a=add('洞石 A · 颜色纹理',box(1.16,1.47,1.06),[-3.40,1.345,-.48],'#f0e1c8',sample);
  const b=add('洞石 B · 法线贴图',box(1.16,1.47,1.06),[-1.97,1.345,-.48],'#f0e1c8',{...sample,mapped:true});
  a.rotation.y=b.rotation.y=-.18;

  const sphere=r=>new T.SphereGeometry(r,96,64);
  add('抛光不锈钢球',sphere(.70),[-1.05,.70,1.37],'#424446',
    {probe:true,reflectivity:.98,sheen:.83,gloss:110});
  const ring=add('拉丝古铜环',new T.TorusGeometry(.85,.245,64,144),
    [.18,2.48,-1.18],'#805b3e',{brushed:true,reflectivity:.53,sheen:.68,gloss:60});
  ring.scale.set(1.01,1.31,.87);
  ring.position.y=1.10+1.095*1.31-.055;
  ring.rotation.y=-.20;

  // A hollow lathed profile with shallow vertical flutes that catch the key light.
  function vessel(profile,flutes,amplitude) {
    const curve=new T.CatmullRomCurve3(profile.map(([r,h])=>new T.Vector3(r,h,0)));
    const points=curve.getPoints(130).map(v=>new T.Vector2(Math.max(.001,v.x),v.y));
    const segments=192, geometry=new T.LatheGeometry(points,segments);
    const pos=geometry.attributes.position;
    for(let i=0;i<pos.count;i++) {
      const x=pos.getX(i),y=pos.getY(i),z=pos.getZ(i);
      const envelope=T.MathUtils.smoothstep(y,.04,.20)*(1-T.MathUtils.smoothstep(y,profile[5][1],profile[6][1]));
      const factor=1+amplitude*envelope*Math.cos(Math.atan2(x,z)*flutes);
      pos.setXYZ(i,x*factor,y,z*factor);
    }
    geometry.computeVertexNormals();
    const normals=geometry.attributes.normal;
    for(let i=0;i<points.length;i++){
      const j=segments*points.length+i;
      const n=new T.Vector3().fromBufferAttribute(normals,i).add(new T.Vector3().fromBufferAttribute(normals,j)).normalize();
      normals.setXYZ(i,n.x,n.y,n.z);
      normals.setXYZ(j,n.x,n.y,n.z);
    }
    return geometry;
  }
  add('烟灰色棱纹玻璃杯',vessel([[.01,.016],[.39,.016],[.48,.07],[.49,.24],[.51,.76],
    [.516,.94],[.515,1.03],[.485,1.036],[.479,.98],[.45,.17],[.39,.14],[.01,.14]],28,.019),
    [1.10,-.012,1.42],'#80948e',{probe:true,opacity:.38,reflectivity:.8,sheen:.9,gloss:105});
  add('青瓷细颈瓶',vessel([[.01,.014],[.39,.014],[.50,.08],[.68,.47],[.70,.95],
    [.59,1.36],[.265,1.73],[.22,1.94],[.245,2.04],[.24,2.08],[.194,2.08],[.185,1.96],[.175,1.78],[.01,1.7]],36,.008),
    [2.65,.408,-.06],'#79958c',{reflectivity:.25,sheen:.8,gloss:84});
  const lamp=new T.Mesh(sphere(.045),new T.MeshBasicMaterial({color:0xf4d4ae}));
  lamp.position.copy(global.pointPosition.value);
  lamp.visible=false;
  scene.add(lamp);
  return {scene,objects,glass,global,lamp,probes};
}
