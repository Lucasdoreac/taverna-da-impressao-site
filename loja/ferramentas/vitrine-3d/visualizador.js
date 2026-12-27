// Three.js r187, fonte vendor MIT compartilhada do Rigador; sem CDN, sem telemetria.
import { WebGLRenderer, Scene, PerspectiveCamera, HemisphereLight, DirectionalLight, Vector3, Box3, Color, ACESFilmicToneMapping, Group, Mesh, PlaneGeometry, MeshStandardMaterial } from 'three';
import { OrbitControls } from './vendor/three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from './vendor/three/examples/jsm/loaders/GLTFLoader.js';
const $ = id => document.getElementById(id);
const palco=$('palco3d'), canvas=$('canvas3d'), estado=$('estado3d');
let renderer, controles, cena, camera, modelo, seq=0, quadro=0, selecionado='gargula', iniciado=false, dados;
const texto=(id,valor)=>{$(id).textContent=valor;};
const descarregar = objeto => { objeto?.traverse(o=>{ if(o.isMesh){o.geometry?.dispose();for(const m of [].concat(o.material??[]))m.dispose?.();} }); };
function render(){
  if(!renderer||quadro||document.hidden||!palco.getBoundingClientRect().width)return;
  quadro=requestAnimationFrame(()=>{quadro=0;renderer.render(cena,camera);});
}
function redimensionar(){
  if(!renderer)return;
  const {width,height}=palco.getBoundingClientRect();if(width<2||height<2)return;
  renderer.setPixelRatio(Math.min(devicePixelRatio,1.5));renderer.setSize(width,height,false);camera.aspect=width/height;camera.updateProjectionMatrix();render();
}
function criar(){
  renderer=new WebGLRenderer({canvas,antialias:true,alpha:false,powerPreference:'low-power'});
  renderer.toneMapping=ACESFilmicToneMapping;renderer.toneMappingExposure=1.25;
  cena=new Scene();cena.background=new Color('#24211e');
  camera=new PerspectiveCamera(36,1,.01,50);
  controles=new OrbitControls(camera,canvas);controles.enableDamping=false;controles.enablePan=false;controles.enableZoom=true;
  controles.minDistance=1.45;controles.maxDistance=6;controles.maxPolarAngle=Math.PI*.88;
  controles.addEventListener('change',render);
  const h=new HemisphereLight(0xfff2d6,0x4f4244,2.5);cena.add(h);
  const key=new DirectionalLight(0xffe5b9,3.2);key.position.set(3,5,4);cena.add(key);
  const fill=new DirectionalLight(0xaaccff,1.6);fill.position.set(-3,2,-3);cena.add(fill);
  const piso=new Mesh(new PlaneGeometry(20,20),new MeshStandardMaterial({color:0x332e29,roughness:1}));
  piso.rotation.x=-Math.PI/2;piso.position.y=-.01;cena.add(piso);
  redimensionar();new ResizeObserver(redimensionar).observe(palco);
  canvas.addEventListener('webglcontextlost',()=>{estado.textContent='Visualização 3D indisponível neste aparelho. Consulte a ficha e a fonte original.';});
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)render();});
}
function enquadrar(){
  if(!modelo)return;
  const b=new Box3().setFromObject(modelo),size=b.getSize(new Vector3()), centro=b.getCenter(new Vector3());
  const dist=Math.max(size.y,size.x/Math.max(.65,camera.aspect),size.z)*1.6/(2*Math.tan(camera.fov*Math.PI/360));
  camera.position.copy(centro).add(new Vector3(1,.63,1.35).normalize().multiplyScalar(Math.max(2.3,dist)));
  controles.target.copy(centro);controles.update();render();
}
function detalhes(x){
  texto('nome3d',x.nome);texto('dimensoes3d',x.dimensoes_stl_mm.map(n=>Math.round(n*10)/10).join(' × ')+' mm');
  texto('triangulos3d',new Intl.NumberFormat('pt-BR').format(x.triangulos)+' triângulos, sem decimação');
  texto('processo3d',x.processo);texto('autor3d',x.autor);$('origem3d').href=x.origem;
  $('licenca3d').href=x.licenca_url;texto('licenca3d',x.licenca);
  canvas.setAttribute('aria-label',x.nome+' visualização digital em três dimensões. Use os botões para girar e repor a câmera.');
}
async function selecionar(id){
  selecionado=id;
  const n=++seq, x=dados?.modelos.find(m=>m.id===id);if(!x)return;
  detalhes(x);
  for(const b of document.querySelectorAll('[data-modelo3d]'))b.setAttribute('aria-pressed',String(b.dataset.modelo3d===id));
  palco.dataset.carregado='';estado.textContent='Carregando modelo detalhado…';
  $('controles3d').hidden=true;
  try{
    if(!renderer)criar();
    const gltf=await new GLTFLoader().loadAsync('/modelos3d/'+x.glb);
    if(n!==seq){descarregar(gltf.scene);return;}
    if(modelo){cena.remove(modelo);descarregar(modelo);}
    modelo=new Group();modelo.add(gltf.scene);
    const box=new Box3().setFromObject(gltf.scene), size=box.getSize(new Vector3()), centro=box.getCenter(new Vector3());
    // Enquadramento uniforme, mantendo todas as faces e proporções.
    const escala=1.7/Math.max(size.x,size.y,size.z);
    gltf.scene.position.sub(new Vector3(centro.x,box.min.y,centro.z));modelo.scale.setScalar(escala);cena.add(modelo);
    enquadrar();palco.dataset.carregado=x.id;estado.textContent='Modelo carregado. Arraste para girar, use os controles para reposicionar.';$('controles3d').hidden=false;
  }catch(e){if(n===seq){estado.textContent='Não foi possível abrir o 3D. A ficha e a fonte original continuam disponíveis.';palco.dataset.carregado='erro';}}
}
$('reset3d').addEventListener('click',enquadrar);
for(const b of document.querySelectorAll('[data-angulo]'))b.addEventListener('click',()=>{
 if(!modelo)return;
 const delta=Number(b.dataset.angulo), d=camera.position.clone().sub(controles.target);
 d.applyAxisAngle(new Vector3(0,1,0),delta);camera.position.copy(controles.target).add(d);controles.update();render();
});
for(const b of document.querySelectorAll('[data-modelo3d]'))b.addEventListener('click',()=>{selecionado=b.dataset.modelo3d;void iniciar();if(dados)void selecionar(selecionado);});
async function iniciar(){
 if(iniciado)return;iniciado=true;
 try{const r=await fetch('/modelos3d/manifesto.json');if(!r.ok)throw Error('manifesto');dados=await r.json();await selecionar(selecionado);}
 catch{estado.textContent='Não foi possível preparar o visualizador 3D. As referências estão abaixo.';}
}
const obs=new IntersectionObserver(e=>{if(e.some(x=>x.isIntersecting)){obs.disconnect();void iniciar();}},{rootMargin:'100px'});
obs.observe(palco);
