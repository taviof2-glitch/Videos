// Página pública del 3D (/v/<código>): el cliente gira con el dedo su mueble, cocina o cuarto y abre puertas.
// Solo existe si el negocio compartió el enlace desde la cotización.
import { SUPABASE_KEY, SUPABASE_URL } from './_auth.js'

type Req = { query?: Record<string, string | string[] | undefined> }
type Res = { status: (n: number) => Res; setHeader: (k: string, v: string) => void; send: (b: string) => void }
type View = { title: string; boxes: number[][]; W: number; H: number; D: number; color: string; wallColor?: string; floorColor?: string; counterColor?: string; view: 'frente' | 'cocina'; tonos?: string[] }
type Data = { business: { name?: string; phone?: string; country?: string; logo?: string }; quoteTitle?: string; view: View }

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)
const css = `:root{--bg:#f4f5f3;--card:#fff;--ink:#141414;--muted:#6b6f6a;--line:#e3e5e1}@media (prefers-color-scheme:dark){:root{--bg:#121412;--card:#1c1f1c;--ink:#f1f2ef;--muted:#a3a8a1;--line:#2c302c}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.45 system-ui,-apple-system,"Segoe UI",sans-serif}main{max-width:720px;margin:0 auto;padding:16px;display:grid;gap:12px}
header{display:flex;align-items:center;gap:12px}header img{width:48px;height:48px;border-radius:12px;object-fit:cover}h1{font-size:1.2rem;margin:0}.muted{color:var(--muted)}
#v{position:relative;width:100%;aspect-ratio:1/1.05;border-radius:16px;overflow:hidden;background:#f3f2ee;touch-action:none}#v canvas{position:absolute;inset:0;width:100%;height:100%}
.row{display:flex;gap:8px;flex-wrap:wrap}.btn{flex:1;text-align:center;border:1px solid var(--line);background:var(--card);color:var(--ink);font:inherit;font-weight:600;padding:12px;border-radius:12px;text-decoration:none;cursor:pointer}.wa{background:#1f8f4e;color:#fff;border:0}`

function page(title: string, body: string, script = ''): string {
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${esc(title)}</title><style>${css}</style>
<script type="importmap">{"imports":{"three":"https://cdn.jsdelivr.net/npm/three@0.169.0/build/three.module.js","three/addons/":"https://cdn.jsdelivr.net/npm/three@0.169.0/examples/jsm/"}}</script></head><body><main>${body}</main>${script}</body></html>`
}

/** El dibujo en el navegador del cliente: misma lógica que el 3D de la app, en corto. */
const viewer = `import * as THREE from 'three';import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
const V = JSON.parse(document.getElementById('data').textContent);
const ROLES=['casco','fondo','frente','repisa','tubo','zoclo','cubierta','aparato','tarja','parrilla','pared','piso','vidrio','ref','colchon','tela','madera'],FACES=['+z','-z','+x','-x'];
const el=document.getElementById('v');const r=new THREE.WebGLRenderer({antialias:true});r.setPixelRatio(Math.min(2,devicePixelRatio||1));r.setClearColor(0xf3f2ee);el.appendChild(r.domElement);
const scene=new THREE.Scene();scene.add(new THREE.HemisphereLight(0xffffff,0x8a8478,1.6));const sun=new THREE.DirectionalLight(0xffffff,1.6);sun.position.set(1.5,2.5,3);scene.add(sun);
const cam=new THREE.PerspectiveCamera(38,1,0.05,80);const ctl=new OrbitControls(cam,r.domElement);ctl.enableDamping=true;ctl.maxPolarAngle=Math.PI*0.52;
const m=v=>v/1000,W=V.W,D=V.D,H=V.H,cx=(x,w)=>m(x+w/2-W/2),cz=(z,d)=>m(z+d/2-D/2);
const C=c=>new THREE.Color(c);const base=C(V.color||'#c49a6c');
const M={mat:new THREE.MeshStandardMaterial({color:base,roughness:.75}),front:new THREE.MeshStandardMaterial({color:base.clone().offsetHSL(0,0,.03),roughness:.6}),fondo:new THREE.MeshStandardMaterial({color:0xcfc9bd,roughness:.9}),metal:new THREE.MeshStandardMaterial({color:0xb8bcc0,metalness:.8,roughness:.3}),cub:new THREE.MeshStandardMaterial({color:C(V.counterColor||'#d8d4cc'),roughness:.35}),steel:new THREE.MeshStandardMaterial({color:0xc9cdd1,metalness:.6,roughness:.35}),cook:new THREE.MeshStandardMaterial({color:0x1d1d1d,roughness:.2}),wall:new THREE.MeshStandardMaterial({color:C(V.wallColor||'#ece9e2'),roughness:1}),piso:new THREE.MeshStandardMaterial({color:C(V.floorColor||'#dedbd2'),roughness:.8}),glass:new THREE.MeshStandardMaterial({color:0x9fc4dc,transparent:true,opacity:.35}),ref:new THREE.MeshStandardMaterial({color:0xbdb8ae,roughness:.9}),white:new THREE.MeshStandardMaterial({color:0xf7f6f2,roughness:.7}),tela:new THREE.MeshStandardMaterial({color:0x7d8a96,roughness:1}),wood:new THREE.MeshStandardMaterial({color:0x9a7451,roughness:.7})};
const T=(V.tonos||[]).map(c=>new THREE.MeshStandardMaterial({color:C(c),roughness:.7})),tono=(i,o)=>T[i]||o;
const pz=(p,w,h,d,x,y,z,mt)=>{const g=new THREE.BoxGeometry(m(w),m(h),m(d)),q=new THREE.Mesh(g,mt);if(mt!==M.metal)q.add(new THREE.LineSegments(new THREE.EdgesGeometry(g),edge));q.position.set(m(x),m(y),m(z));p.add(q)};
function cajon(k,fw,h,th,mesh,holder){const t=Math.min(th,18),iz=k[0]-fw/2,ba=k[1]-h/2,z0=-th/2,cw=k[2],ch=k[3],l=k[4],mt=tono(k[5],M.mat),cy=ba+ch/2,mx=iz+cw/2;for(const x of [iz+t/2,iz+cw-t/2])pz(mesh,t,ch,l,x,cy,z0-l/2,mt);for(const z of [z0-t/2,z0-l+t/2])pz(mesh,cw-2*t,ch,t,mx,cy,z,mt);pz(mesh,cw-2*t,4,l-2*t,mx,ba+14,z0-l/2,M.fondo);
const med=new THREE.Group(),f=k[0]>0?12:6,al=Math.min(45,ch*.6);for(const s of [-1,1]){const x=mx+s*cw/2;pz(holder,f/3,al,l,x+s*(f-1.5),cy,z0-l/2,M.metal);pz(med,f/3,al*.62,l,x+s*f/2,cy,z0-l/2,M.metal);pz(mesh,f/3,al*.8,l,x+s*1.5,cy,z0-l/2,M.metal)}holder.add(med);return med}
function bisagras(n,fw,h,th,s,mesh){const g=Math.min(100,h/4);for(let i=0;i<n;i++){const y=-h/2+g+(n>1?i*(h-2*g)/(n-1):0),c=new THREE.Mesh(new THREE.CylinderGeometry(m(17.5),m(17.5),m(2.5),20),M.metal);c.rotation.x=Math.PI/2;c.position.set(s*m(fw/2-22.5),m(y),m(-th/2-1));mesh.add(c);pz(mesh,8,52,2,s*(fw/2-28),y,-th/2-1.5,M.metal);pz(mesh,30,14,9,s*(fw/2-10),y,-th/2-6,M.metal)}}
const edge=new THREE.LineBasicMaterial({color:0,transparent:true,opacity:.18});const group=new THREE.Group();scene.add(group);const walls=[];const doors=[];
const hasFloor=V.boxes.some(b=>ROLES[b[0]]==='piso');if(!hasFloor){const f=new THREE.Mesh(new THREE.CircleGeometry(4,48),new THREE.MeshLambertMaterial({color:0xdedbd2}));f.rotation.x=-Math.PI/2;scene.add(f)}
for(const a of V.boxes){const role=ROLES[a[0]],x=a[1],y=a[2],z=a[3],w=a[4],h=a[5],d=a[6],face=a[7]>=0?FACES[a[7]]:null,hinge=a[8]?'r':'l',drawer=!!a[9];
if(role==='tubo'){const along=w>=d;const rod=new THREE.Mesh(new THREE.CylinderGeometry(m(12),m(12),m(along?w:d),16),M.metal);if(along)rod.rotation.z=Math.PI/2;else rod.rotation.x=Math.PI/2;rod.position.set(cx(x,w),m(y+12),cz(z,d));group.add(rod);continue}
if(role==='frente'){const side=!face||face==='+z'||face==='-z',fw=side?w:d,th=side?d:w;const holder=new THREE.Group();holder.position.set(cx(x,w),m(y+h/2),cz(z,d));holder.rotation.y=face==='+x'?Math.PI/2:face==='-x'?-Math.PI/2:face==='-z'?Math.PI:0;
const g=new THREE.BoxGeometry(m(fw),m(h),m(th));const mesh=new THREE.Mesh(g,tono(a[11],M.front));mesh.add(new THREE.LineSegments(new THREE.EdgesGeometry(g),edge));
const caja=a.length>=18?a.slice(13):null,uno={k:0,va:0,x:x,y:y,w:w,h:h,z:z,f:a[7]};holder.userData.uno=uno;
if(drawer){holder.add(mesh);const med=caja?cajon(caja,fw,h,th,mesh,holder):null,sale=m(caja?caja[4]*.85:Math.min(450,D*.8));doors.push(Object.assign(uno,{drawer:true,pon:k=>{mesh.position.z=sale*k;if(med)med.position.z=sale*k/2}}))}
else if(a[10]){holder.add(mesh);const x0=holder.position.x;doors.push(Object.assign(uno,{corre:a[10],pon:k=>{holder.position.x=x0+m(a[10])*k}}))}else{const p=new THREE.Group();p.position.set((hinge==='r'?1:-1)*m(fw)/2,0,-m(th)/2);mesh.position.set((hinge==='r'?-1:1)*m(fw)/2,0,m(th)/2);p.add(mesh);holder.add(p);if(a[12])bisagras(a[12],fw,h,th,hinge==='r'?1:-1,mesh);const junto=V.boxes.some(c=>c!==a&&ROLES[c[0]]==='frente'&&c[7]===a[7]&&Math.abs(c[3]-z)<40&&c[2]<y+h-2&&c[2]+c[5]>y+2&&Math.abs(a[8]?c[1]-x-w:x-c[1]-c[4])<60);doors.push(Object.assign(uno,{pon:k=>{p.rotation.y=(hinge==='r'?1:-1)*Math.PI*(junto?.5:.55)*k}}))}
group.add(holder);continue}
const g=new THREE.BoxGeometry(m(w),m(h),m(d));let look={fondo:M.fondo,cubierta:M.cub,aparato:M.steel,tarja:M.steel,parrilla:M.cook,pared:M.wall,piso:M.piso,vidrio:M.glass,ref:M.ref,colchon:M.white,tela:M.tela,madera:M.wood}[role]||M.mat;look=tono(a[11],look);
if(role==='pared'&&face){look=M.wall.clone();look.transparent=true;walls.push({mat:look,x:cx(x,w),z:cz(z,d),nx:face==='+x'?1:face==='-x'?-1:0,nz:face==='+z'?1:face==='-z'?-1:0})}
const mesh=new THREE.Mesh(g,look);if(role!=='pared'&&role!=='piso'&&role!=='vidrio')mesh.add(new THREE.LineSegments(new THREE.EdgesGeometry(g),edge));mesh.position.set(cx(x,w),m(y+h/2),cz(z,d));group.add(mesh)}
function fit(){const w=el.clientWidth,h=el.clientHeight;r.setSize(w,h,false);cam.aspect=w/h;cam.updateProjectionMatrix()}fit();new ResizeObserver(fit).observe(el);
const fov=cam.fov*Math.PI/180;const need=(V.view==='cocina'?Math.max(D/1000+1,W/1000/Math.max(.5,cam.aspect)):Math.max(H/1000,(W/1000+D/2000)/Math.max(.5,cam.aspect)))*1.25;const dist=need/(2*Math.tan(fov/2))+D/1000;
const nx=walls.reduce((t,w)=>t+w.nx,0),nz=walls.reduce((t,w)=>t+w.nz,0)||(nx?0:1);const dir=V.view==='cocina'?new THREE.Vector3(nx+nz*.35,.75,nz-nx*.35).normalize():new THREE.Vector3(.45,.28,1).normalize();ctl.target.set(0,H/2000,0);cam.position.set(dir.x*dist,H/2000+dir.y*dist,dir.z*dist);ctl.minDistance=dist*.3;ctl.maxDistance=dist*3;
const bt=document.getElementById('open');if(!doors.length)bt.remove();const dice=()=>{bt.textContent=doors.some(d=>d.va)?'Cerrar todo':'Abrir todo'};
const tapa=(c,b,k)=>{const x=c.x+(c.corre||0)*k;return !c.drawer&&c!==b&&c.f===b.f&&c.z>b.z+1&&x<b.x+b.w-2&&x+c.w>b.x+2&&c.y<b.y+b.h-2&&c.y+c.h>b.y+2};
const estorba=b=>doors.some(c=>tapa(c,b,c.va)&&(c.corre||!c.va));
function abre(d,k){if(k&&d.drawer&&estorba(d))return;if(d.corre&&k)for(const c of doors)if(c!==d&&c.corre&&Math.abs(c.y-d.y)<5)c.va=0;d.va=k;if(!d.drawer)for(const c of doors)if(c.drawer&&c.va&&estorba(c))c.va=0}
bt.onclick=()=>{const hay=doors.some(d=>d.va);if(hay)for(const d of doors)d.va=0;else{const ya=new Set();for(const d of doors)if(!d.drawer&&!(d.corre&&ya.has(d.y))){if(d.corre)ya.add(d.y);d.va=1}for(const d of doors)if(d.drawer&&!estorba(d)){const s=doors.filter(c=>c.drawer&&c.f===d.f&&Math.abs(c.x-d.x)<5);d.va=s.length>1?.45+.55*s.filter(c=>c.y>d.y).length/(s.length-1):1}}dice()};
let ab=null;const cv=r.domElement;cv.addEventListener('pointerdown',e=>{ab=e.isPrimary?[e.clientX,e.clientY]:null});cv.addEventListener('pointerup',e=>{if(!ab||Math.hypot(e.clientX-ab[0],e.clientY-ab[1])>8)return;const q=cv.getBoundingClientRect(),ray=new THREE.Raycaster();ray.setFromCamera(new THREE.Vector2((e.clientX-q.left)/q.width*2-1,1-(e.clientY-q.top)/q.height*2),cam);
for(const t of ray.intersectObjects(group.children,true)){if(!t.object.isMesh||(t.object.material.transparent&&t.object.material.opacity<.9))continue;for(let o=t.object;o;o=o.parent)if(o.userData.uno){const u=o.userData.uno;abre(u,u.va?0:1);dice();return}return}});
(function tick(){ctl.update();for(const d of doors)if(d.k!==d.va){d.k+=(d.va-d.k)*.16;if(Math.abs(d.k-d.va)<.003)d.k=d.va;d.pon(d.k)}for(const w of walls){const front=(cam.position.x-w.x)*w.nx+(cam.position.z-w.z)*w.nz<0;const want=front?.12:1;if(Math.abs(w.mat.opacity-want)>.01){w.mat.opacity+=(want-w.mat.opacity)*.25;w.mat.depthWrite=w.mat.opacity>.9}}r.render(scene,cam);requestAnimationFrame(tick)})();`

export default async function handler(req: Req, res: Res) {
  const raw = req.query?.t
  const token = (Array.isArray(raw) ? raw[0] : raw) ?? ''
  res.setHeader('Content-Type', 'text/html; charset=utf-8')
  res.setHeader('Cache-Control', 'no-store')
  const notFound = () => res.status(404).send(page('3D', '<section><h1>Enlace no válido</h1><p class="muted">Este enlace ya no existe. Pide uno nuevo a quien te lo mandó.</p></section>'))
  if (!/^[A-Za-z0-9_-]{16,64}$/.test(token)) return notFound()
  const r = await fetch(`${SUPABASE_URL}/rest/v1/rpc/public_view3d`, { method: 'POST', headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ p_token: token }) }).catch(() => null)
  const d = r && r.ok ? ((await r.json()) as Data | null) : null
  if (!d?.view?.boxes?.length) return notFound()
  const b = d.business ?? {}
  const phone = (b.phone ?? '').replace(/\D/g, '')
  const wa = phone ? `https://wa.me/${phone.length === 10 ? `52${phone}` : phone}?text=${encodeURIComponent(`Hola, vi el 3D de «${d.view.title}»`)}` : ''
  const body = `<header>${b.logo && /^(https:|data:image\/)/.test(b.logo) ? `<img src="${esc(b.logo)}" alt="">` : ''}<div><h1>${esc(d.view.title)}</h1><div class="muted">${esc(b.name ?? '')}</div></div></header>
<div id="v"></div><p class="muted">Gíralo con un dedo, acércate con dos y toca cada puerta o cajón para abrirlo. Es una vista de cómo va a quedar; las medidas finales son las de la cotización.</p>
<div class="row"><button class="btn" id="open">Abrir todo</button>${wa ? `<a class="btn wa" href="${esc(wa)}">Escribir por WhatsApp</a>` : ''}</div>
<script type="application/json" id="data">${JSON.stringify(d.view).replace(/</g, '\\u003c')}</script>`
  return res.status(200).send(page(`${d.view.title} · ${b.name ?? '3D'}`, body, `<script type="module">${viewer}</script>`))
}
