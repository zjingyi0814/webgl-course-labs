import * as T from './vendor/three.module.js';
import {vertex,fragment} from './shaders.js';

export function courtyard() {
  const scene=new T.Scene();
  scene.background=new T.Color('#263d48');
  const textureLoader=new T.TextureLoader();
  function tile(file,srgb=true) {
    const texture=textureLoader.load('assets/'+file+'.jpg');
    texture.colorSpace=srgb?T.SRGBColorSpace:T.NoColorSpace;
    texture.wrapS=texture.wrapT=T.RepeatWrapping;
    texture.anisotropy=8;
    return texture;
  }
  const stone=tile('stone'), normal=tile('normal',false);
  const env=new T.CubeTextureLoader().setPath('assets/').load(['px','nx','py','ny','pz','nz'].map(n=>n+'.jpg'));
  env.colorSpace=T.SRGBColorSpace;
  const global={
    lightDir:{value:new T.Vector3(-4,8,5).normalize()},
    pointPosition:{value:new T.Vector3(2.2,3.4,1.2)},
    components:{value:new T.Vector3(1,1,1)}, blinn:{value:false}, toon:{value:false},
    soft:{value:true}, pointShadows:{value:true}, environmentMap:{value:env},
    lightMatrix:{value:new T.Matrix4()},mapSize:{value:1024},bias:{value:.0015},
    pointFar:{value:24},shadowMap:{value:null},pointDepth:{value:null}
  };
  const objects=[], glass=[];
  function add(name,geometry,xyz,color,settings={}) {
    const {bitmap=false,mapped=false,reflectivity=0,opacity=1,pickable=true}=settings;
    const params={color,ambient:.28,specular:.58,exponent:32,mapped};
    const u={...global,albedo:{value:new T.Color(color)},ambient:{value:params.ambient},specular:{value:params.specular},
      exponent:{value:params.exponent},textured:{value:bitmap},mapped:{value:mapped},bitmap:{value:stone},
      normalBitmap:{value:normal},reflectivity:{value:reflectivity},opacityValue:{value:opacity},selection:{value:0}};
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
  const floor=new T.PlaneGeometry(17,13);
  const uv=floor.attributes.uv;
  for(let i=0;i<uv.count;i++)uv.setXY(i,uv.getX(i)*8,uv.getY(i)*6);
  add('石板地面',floor,[0,0,0],'#a5a09a',{bitmap:true,pickable:false}).rotation.x=-Math.PI/2;
  add('后方围墙',box(17,3.4,.35),[0,1.7,-5.65],'#a68873',{pickable:false});
  add('侧面围墙',box(.35,2.7,10),[-7.65,1.35,-.6],'#8f988d',{pickable:false});
  add('围墙压顶',box(17,.2,.62),[0,3.43,-5.65],'#544a44',{pickable:false});
  for(let i=0;i<13;i++){
    const x=-7.1+i*1.18;
    add('围墙竖格',box(.09,2.5,.14),[x,1.54,-5.39],'#766351',{pickable:false});
  }
  const platforms=[
    [-3.65,.34,-1.85,2.55],[-.85,.36,-1.85,2.55],[2.15,.48,-1.85,2.65],
    [-2.7,.26,1.48,2.45],[.30,.27,1.66,2.25],[3.14,.38,1.55,2.45]
  ];
  for(const [x,y,z,w] of platforms){
    add('基座',box(w,2*y,w*.71),[x,y,z],'#596367',{pickable:false});
    add('基座台面',box(w+.08,.13,w*.73),[x,2*y,z],'#8d9c9b',{pickable:false});
  }
  const cubeA=add('砖块 A · 普通纹理',box(1.47,1.47,1.47),[-3.65,1.49,-1.85],'#dfaa7f',{bitmap:true});
  const cubeB=add('砖块 B · 法线贴图',box(1.47,1.47,1.47),[-.85,1.54,-1.85],'#dfaa7f',{bitmap:true,mapped:true});
  cubeA.rotation.y=cubeB.rotation.y=.29;
  const sphere=(r)=>new T.SphereGeometry(r,64,36);
  add('镜面钢球',sphere(.83),[2.15,1.86,-1.85],'#35475a',{reflectivity:.78});
  add('橙色陶瓷环',new T.TorusGeometry(.55,.22,34,70),[-2.7,1.34,1.48],'#f47743').rotation.set(.1,.25,-.28);
  add('绿色玻璃体',new T.IcosahedronGeometry(.80,0),[.30,1.38,1.66],'#58e1bd',{opacity:.47,reflectivity:.24}).rotation.y=.5;
  add('釉蓝陶瓷壶',new T.LatheGeometry([
    [0,0],[.39,0],[.53,.18],[.59,.46],[.57,.74],[.46,1.0],[.26,1.22],[.25,1.40],
    [.31,1.40],[.32,1.47],[.21,1.47],[.19,1.36],[.18,1.17],[0,1.06]
  ].map(([x,y])=>new T.Vector2(x,y)),52),[3.14,.83,1.55],'#52a4d7');
  const lamp=new T.Mesh(sphere(.135),new T.MeshBasicMaterial({color:0xffb86a}));
  lamp.position.copy(global.pointPosition.value);
  scene.add(lamp);
  for(const x of [-5.9,5.4]){
    add('护栏花箱',box(1.05,.82,1.1),[x,.41,-3.5],'#8d6956',{pickable:false});
    for(let i=0;i<6;i++){
      const phase=i*2.4;
      const leaf=add('枝叶',new T.IcosahedronGeometry(.29,0),[x+.26*Math.cos(phase),.92+.16*i,-3.5+.25*Math.sin(phase)],i%2?'#648453':'#426447',{pickable:false});
      leaf.scale.y=1.7;
    }
  }
  return {scene,objects,glass,global,lamp};
}
