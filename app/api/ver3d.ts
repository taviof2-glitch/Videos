// Página pública del 3D (/v/<código>): el cliente gira con el dedo su mueble, cocina o cuarto y abre puertas.
// Solo existe si el negocio compartió el enlace desde la cotización.
import { SUPABASE_KEY, SUPABASE_URL } from './_auth.js'

type Req = { query?: Record<string, string | string[] | undefined> }
type Res = { status: (n: number) => Res; setHeader: (k: string, v: string) => void; send: (b: string) => void }
type View = { title: string; boxes: number[][]; W: number; H: number; D: number; color: string; wallColor?: string; floorColor?: string; counterColor?: string; view: 'frente' | 'cocina' }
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
const edge=new THREE.LineBasicMaterial({color:0,transparent:true,opacity:.18});const group=new THREE.Group();scene.add(group);const walls=[];const doors=[];
const hasFloor=V.boxes.some(b=>ROLES[b[0]]==='piso');if(!hasFloor){const f=new THREE.Mesh(new THREE.CircleGeometry(4,48),new THREE.MeshLambertMaterial({color:0xdedbd2}));f.rotation.x=-Math.PI/2;scene.add(f)}
for(const a of V.boxes){const role=ROLES[a[0]],x=a[1],y=a[2],z=a[3],w=a[4],h=a[5],d=a[6],face=a[7]>=0?FACES[a[7]]:null,hinge=a[8]?'r':'l',drawer=!!a[9];
if(role==='tubo'){const along=w>=d;const rod=new THREE.Mesh(new THREE.CylinderGeometry(m(12),m(12),m(along?w:d),16),M.metal);if(along)rod.rotation.z=Math.PI/2;else rod.rotation.x=Math.PI/2;rod.position.set(cx(x,w),m(y+12),cz(z,d));group.add(rod);continue}
if(role==='frente'){const side=!face||face==='+z'||face==='-z',fw=side?w:d,th=side?d:w;const holder=new THREE.Group();holder.position.set(cx(x,w),m(y+h/2),cz(z,d));holder.rotation.y=face==='+x'?Math.PI/2:face==='-x'?-Math.PI/2:face==='-z'?Math.PI:0;
const g=new THREE.BoxGeometry(m(fw),m(h),m(th));const mesh=new THREE.Mesh(g,M.front);mesh.add(new THREE.LineSegments(new THREE.EdgesGeometry(g),edge));
if(drawer){holder.add(mesh);doors.push({drawer:true,mesh,reach:m(Math.min(450,450))})}else{const p=new THREE.Group();p.position.set((hinge==='r'?1:-1)*m(fw)/2,0,-m(th)/2);mesh.position.set((hinge==='r'?-1:1)*m(fw)/2,0,m(th)/2);p.add(mesh);holder.add(p);doors.push({pivot:p,hinge})}
group.add(holder);continue}
const g=new THREE.BoxGeometry(m(w),m(h),m(d));let look={fondo:M.fondo,cubierta:M.cub,aparato:M.steel,tarja:M.steel,parrilla:M.cook,pared:M.wall,piso:M.piso,vidrio:M.glass,ref:M.ref,colchon:M.white,tela:M.tela,madera:M.wood}[role]||M.mat;
if(role==='pared'&&face){look=M.wall.clone();look.transparent=true;walls.push({mat:look,x:cx(x,w),z:cz(z,d),nx:face==='+x'?1:face==='-x'?-1:0,nz:face==='+z'?1:face==='-z'?-1:0})}
const mesh=new THREE.Mesh(g,look);if(role!=='pared'&&role!=='piso'&&role!=='vidrio')mesh.add(new THREE.LineSegments(new THREE.EdgesGeometry(g),edge));mesh.position.set(cx(x,w),m(y+h/2),cz(z,d));group.add(mesh)}
function fit(){const w=el.clientWidth,h=el.clientHeight;r.setSize(w,h,false);cam.aspect=w/h;cam.updateProjectionMatrix()}fit();new ResizeObserver(fit).observe(el);
const fov=cam.fov*Math.PI/180;const need=(V.view==='cocina'?Math.max(D/1000+1,W/1000/Math.max(.5,cam.aspect)):Math.max(H/1000,(W/1000+D/2000)/Math.max(.5,cam.aspect)))*1.25;const dist=need/(2*Math.tan(fov/2))+D/1000;
const dir=V.view==='cocina'?new THREE.Vector3(.35,.75,1).normalize():new THREE.Vector3(.45,.28,1).normalize();ctl.target.set(0,H/2000,0);cam.position.set(dir.x*dist,H/2000+dir.y*dist,dir.z*dist);ctl.minDistance=dist*.3;ctl.maxDistance=dist*3;
let open=false;document.getElementById('open').onclick=e=>{open=!open;e.target.textContent=open?'Cerrar puertas':'Abrir puertas y cajones';for(const d of doors){if(d.drawer)d.mesh.position.z=open?d.reach:0;else d.pivot.rotation.y=open?(d.hinge==='r'?1:-1)*Math.PI*.55:0}};
(function tick(){ctl.update();for(const w of walls){const front=(cam.position.x-w.x)*w.nx+(cam.position.z-w.z)*w.nz<0;const want=front?.12:1;if(Math.abs(w.mat.opacity-want)>.01){w.mat.opacity+=(want-w.mat.opacity)*.25;w.mat.depthWrite=w.mat.opacity>.9}}r.render(scene,cam);requestAnimationFrame(tick)})();`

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
<div id="v"></div><p class="muted">Gíralo con un dedo y acércate con dos. Es una vista de cómo va a quedar; las medidas finales son las de la cotización.</p>
<div class="row"><button class="btn" id="open">Abrir puertas y cajones</button>${wa ? `<a class="btn wa" href="${esc(wa)}">Escribir por WhatsApp</a>` : ''}</div>
<script type="application/json" id="data">${JSON.stringify(d.view).replace(/</g, '\\u003c')}</script>`
  return res.status(200).send(page(`${d.view.title} · ${b.name ?? '3D'}`, body, `<script type="module">${viewer}</script>`))
}
