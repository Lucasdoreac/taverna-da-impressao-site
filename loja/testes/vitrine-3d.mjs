// Prova isolada da vitrine estática; não chama Supabase/contas/Worker nem abre navegador do Hako.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile,mkdir,stat} from 'node:fs/promises';
import {resolve,extname,join} from 'node:path';
import {createHash} from 'node:crypto';
import {chromium} from 'playwright-core';
const out=process.env.SAIDA||'saida-vitrine-3d';await mkdir(out,{recursive:true});
const root=resolve('public'), manifest=JSON.parse(await readFile(join(root,'modelos3d/manifesto.json'),'utf8'));
for(const m of manifest.modelos){
 const buf=await readFile(join(root,'modelos3d',m.glb));assert.equal(createHash('sha256').update(buf).digest('hex'),m.glb_sha256);assert.equal(buf.length,m.glb_bytes);
 const len=buf.readUInt32LE(12), gltf=JSON.parse(buf.subarray(20,20+len));
 const faces=gltf.meshes.flatMap(x=>x.primitives).reduce((n,p)=>n+gltf.accessors[p.indices].count/3,0);
 assert.equal(faces,m.triangulos);assert.match(m.licenca,/^CC BY/);
}
const headers=(await readFile(join(root,'_headers'),'utf8')).split('\n').filter(x=>/^  [\w-]+:/.test(x)).slice(0,6).map(x=>{const p=x.indexOf(':');return[x.slice(2,p),x.slice(p+1).trim()]});
const tipos={'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.json':'application/json','.glb':'model/gltf-binary','.svg':'image/svg+xml','.woff2':'font/woff2'};
const servidor=createServer(async(req,res)=>{
 const u=new URL(req.url,'http://x'); for(const [k,v] of headers)res.setHeader(k,v);
 if(u.pathname.startsWith('/api/')){
  res.setHeader('content-type','application/json');
  if(u.pathname==='/api/catalogo')return res.end(JSON.stringify({total:1,por_pagina:12,produtos:[{slug:'golem-de-pedra',nome:'Golem ilustrativo',resumo:'Modelo sintético',imagem:{caminho:'pecas/golem-de-pedra.svg',alt:'Ilustração low poly'},preco_centavos:1000,pronta:true}],filtros:{materiais:[],escalas:[],categorias:[{slug:'kids',nome:'Kids',n:1}]}}));
  return res.end('{}');
 }
 try{let path=resolve(root,'.'+u.pathname);if(!path.startsWith(root+'/')&&path!==root)throw Error('path');if((await stat(path)).isDirectory())path=join(path,'index.html');res.setHeader('content-type',tipos[extname(path)]||'application/octet-stream');res.end(await readFile(path));}catch{res.statusCode=404;res.end('não encontrado');}
});
await new Promise(r=>servidor.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+servidor.address().port;
let nav;
try{
 nav=await chromium.launch({headless:true,executablePath:process.env.CHROME||'/usr/bin/google-chrome',args:['--no-sandbox','--enable-unsafe-swiftshader']});
 for(const [width,height] of [[1280,900],[390,844]]){
  const p=await nav.newPage({viewport:{width,height},deviceScaleFactor:1});const erros=[],assets=[],externos=[];
  p.on('pageerror',e=>erros.push(String(e)));
  p.on('request',r=>{const u=r.url();if(!u.startsWith(base))externos.push(u); if(u.endsWith('.glb'))assets.push(u);});
  await p.goto(base);await p.locator('#palco3d').scrollIntoViewIfNeeded();
  await p.locator('#palco3d[data-carregado="gargula"]').waitFor({timeout:30000});
  assert.equal(assets.length,1);assert.ok(assets[0].endsWith('gargula.glb'));assert.equal(await p.locator('#kids').count(),1);
  await p.screenshot({path:join(out,'gargula-'+width+'.png')});
  const before=await p.locator('#palco3d').screenshot();
  await p.getByRole('button',{name:'Girar para a direita'}).click();await p.waitForTimeout(300);
  assert.notDeepEqual(await p.locator('#palco3d').screenshot(),before,'o 3D deve responder à rotação');
  for(const id of ['escada-pedra','base-pedra']){
    await p.locator('[data-modelo3d="'+id+'"]').click();
    await p.locator('#palco3d[data-carregado="'+id+'"]').waitFor({timeout:30000});
    await p.locator('#palco3d').screenshot({path:join(out,id+'-'+width+'.png')});
  }
  assert.equal(assets.length,3);assert.deepEqual(externos,[]);assert.deepEqual(erros,[]);
  await p.locator('a[href="#kids"]').click();await p.getByRole('heading',{name:'Taverna Kids'}).waitFor();await p.locator('#lista .peca').waitFor();
  assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await p.screenshot({path:join(out,'kids-'+width+'.png')});
  await p.getByLabel('Buscar peças').fill('golem');await p.getByRole('button',{name:'Buscar',exact:true}).click();
  await p.waitForURL('**/?q=golem');assert.equal(await p.locator('#modelos3d').isVisible(),false);
  await p.close();
  console.log('PASS',width,'3 GLBs SHA/triângulos, rotação real, Kids, sem rede externa');
 }
}finally{await nav?.close();servidor.close();}
