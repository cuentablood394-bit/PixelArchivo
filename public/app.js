/* PixelArchivo — frontend SPA (sin frameworks, sin build) */
const $ = (s, el=document) => el.querySelector(s);
const $$ = (s, el=document) => [...el.querySelectorAll(s)];
const app = $('#app');
let CONSOLES = [], PLATFORMS=[], CSRF='', ADS = { home:false, game:false, article:false };
let commentSort = 'recent', selectedRating = 0;

const esc = s => String(s ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
const stars = avg => {
  if (!avg) return '<span class="muted small">Sin valoraciones aún</span>';
  const full = Math.round(avg);
  return `<span class="stars" title="${avg} de 5">${'★'.repeat(full)}<span class="off">${'★'.repeat(5-full)}</span></span> <span class="small muted">${avg}/5</span>`;
};
let MEDIA_ORIGIN='', SETUP_ERROR='';
const safeMedia = x => {
 if(/^\/media\/[a-zA-Z0-9._-]+$/.test(x||''))return x;
 try{const u=new URL(x);return MEDIA_ORIGIN && u.origin===MEDIA_ORIGIN && /^\/storage\/v1\/object\/public\/game-images\/[a-zA-Z0-9._-]+\.webp$/.test(u.pathname)?x:'';}catch{return '';}
};
const cover = (g, cls='') => safeMedia(g.cover_url) ? `<div class="artwork ${cls}"><img src="${esc(g.cover_url)}" alt="${esc(g.title)} — imagen del juego" loading="lazy"><span class="artwork-label">${esc(g.console)} <span>${g.year||''}</span></span></div>` : `<div class="cover ${cls}" style="background:${esc(g.cover_color||'#2F5D50')}">
  <span class="c-console">${esc(g.console)}</span>
  <span class="c-title">${esc(g.title)}</span>
  <span class="c-year">${g.year||''} · ${esc(g.language||'')}</span>
  <span class="c-band" style="background:${esc(g.cover_accent||'#D9A441')}"></span></div>`;
const platformNames=g=>(g.platform_slugs||[]).map(s=>PLATFORMS.find(p=>p.slug===s)?.name||s).join(' / ')||g.console;
const itemCard = g => `<article class="item">${cover(g,'small')}
  <div class="item-body"><h3><a href="/juego/${esc(g.slug)}" data-route>${esc(g.title)}</a></h3>
  <div>${stars(g.avg_rating)}</div>
  <div class="item-meta">${esc(platformNames(g))} · ${g.year||'—'} · ${esc(g.format||'')}</div></div></article>`;
let monetagLoaded=false;
const placement=()=>location.pathname.startsWith('/admin')?'':location.pathname.startsWith('/juego/')?'game':/^\/(guia|guias|articulos)/.test(location.pathname)?'article':'home';
function loadMonetag(){
 const p=placement();if(monetagLoaded||!p||!ADS[p])return;monetagLoaded=true;
 const zones=[...(ADS.vignette!==false?[{id:'12438831',src:'https://n6wxm.com/vignette.min.js'}]:[]),...(ADS.in_page_push!==false?[{id:'12438826',src:'https://nap5k.com/tag.min.js'}]:[])];
 for(const z of zones){if(document.querySelector(`script[data-pixelarchivo-zone="${z.id}"]`))continue;const script=document.createElement('script');script.dataset.zone=z.id;script.dataset.pixelarchivoZone=z.id;script.src=z.src;script.async=true;document.body.appendChild(script);}
}
// These formats are not banners. Do not fabricate an empty slot or an impression.
const adSlot=()=>'';
const fmtDate = d => {if(!d)return '';const normalized=d.replace(' ','T');const date=new Date(/(?:Z|[+-]\d{2}:?\d{2})$/.test(normalized)?normalized:normalized+'Z');return Number.isNaN(date.getTime())?'—':date.toLocaleDateString('es-ES',{day:'numeric',month:'long',year:'numeric'});};

async function api(path, opts={}) {
  const r = await fetch(path, { headers:{'Content-Type':'application/json',...(CSRF?{'x-csrf-token':CSRF}:{})}, ...opts });
  const data = await r.json().catch(()=>({}));
  if (!r.ok) throw new Error(data.error || 'Error de red');
  return data;
}
function navigate(path) { if(!location.pathname.startsWith('/admin')||!path.startsWith('/admin')){location.assign(path);return;} history.pushState({},'',path); render(); window.scrollTo(0,0); }
document.addEventListener('click', e => {
  const a = e.target.closest('a[data-route]');
  if (a) { e.preventDefault(); navigate(a.getAttribute('href')); }
});
window.addEventListener('popstate', render);

async function init() {
  $('#today').textContent = new Date().toLocaleDateString('es-ES',{weekday:'long',day:'numeric',month:'long',year:'numeric'});
  CONSOLES = await api('/api/consoles').catch(()=>[]); PLATFORMS=await api('/api/platforms').catch(()=>[]);
  const sel = $('#consoleFilter');
  CONSOLES.forEach(c => { const o=document.createElement('option'); o.value=c; o.textContent=c; sel.appendChild(o); });
  $('#footerConsoles').textContent = CONSOLES.join(' · ');
  const cfg = await api('/api/config').catch(e=>{SETUP_ERROR=e.message;return null;});
  if (cfg) { ADS=cfg.ads; MEDIA_ORIGIN=cfg.mediaOrigin||''; }
  $('#searchForm').addEventListener('submit', e => {
    e.preventDefault();
    const q = $('#q').value.trim(), c = $('#consoleFilter').value;
    const p = new URLSearchParams(); if (q) p.set('q',q); if (c) p.set('platform',PLATFORMS.find(p=>p.name===c)?.slug||c);
    navigate('/?'+p.toString());
  });
  await render();
  loadMonetag();
}

function render() {
  return renderRoute().catch(e=>{app.innerHTML=`<h1>No se pudo cargar esta sección</h1><div class="notice">${esc(e.message)}</div><p><a href="/" data-route>Volver al archivo</a></p>`;});
}
async function renderRoute() {
  if(/^\/(consolas|consola\/|emuladores|guias|guia\/)/.test(location.pathname))return;
  document.title = 'PixelArchivo — Juegos de PC y consolas en Android';
  const path = location.pathname;
  const qs = new URLSearchParams(location.search);
  $$('#mainnav a').forEach(a => a.classList.toggle('active', a.getAttribute('href')===path || (path==='/' && a.getAttribute('href')==='/')));
  if (SETUP_ERROR && !path.startsWith('/admin')) {app.innerHTML=`<h1>Archivo pendiente de configuración</h1><div class="notice info">${esc(SETUP_ERROR)}</div><p>El diseño ya está desplegado. Falta conectar la base de datos: configura las variables de Netlify y ejecuta el esquema y el catálogo inicial en Supabase. Instrucciones en DEPLOY.md.</p>`;return;}
  if (path === '/') return homePage(qs);
  if (path.startsWith('/articulos/')) return articlePage();
  if (path === '/solicitudes') return requestsPage();
  if (path.startsWith('/juego/')) return gamePage(path.split('/')[2]);
  if (path === '/admin' || path.startsWith('/admin/')) return adminPage(path);
  app.innerHTML = `<h1>Página no encontrada</h1><p>La dirección que buscas no existe. <a href="/" data-route>Vuelve a la portada</a>.</p>`;
}

/* ---------- PORTADA ---------- */
async function homePage(qs) {
 const data=await api('/api/games?'+new URLSearchParams({...Object.fromEntries(qs),envelope:'1'}));
 const page=data.page,pages=Math.ceil(data.total/data.page_size);
 const link=n=>'/?'+new URLSearchParams({...Object.fromEntries(qs),page:n});
 app.innerHTML=`<p class="eyebrow">EL ARCHIVO / ${new Date().getFullYear()}</p><h1>El mundo de PC y consolas,<br>en Android.</h1><p class="lede">Ediciones oficiales, ports y emulación para jugar en tu móvil. Consulta requisitos, instrucciones y fuentes antes de instalar.</p><nav class="platform-index" aria-label="Explorar plataformas">${PLATFORMS.map(p=>`<a href="/consola/${esc(p.slug)}">${esc(p.name)}</a>`).join('')}</nav><div class="section-head"><h2>${qs.size?'Resultados del catálogo':'Últimas incorporaciones'}</h2><span>${data.total} fichas</span></div><form id="catalogFilters" class="catalog-filters"><label>Tipo<select name="type"><option value="">Todos</option>${[['game','Juego'],['port','Port'],['homebrew','Homebrew'],['recompilation','Recompilación'],['fangame','Fan game'],['emulation','Emulación']].map(([v,l])=>`<option value="${v}" ${qs.get('type')===v?'selected':''}>${l}</option>`).join('')}</select></label><label>Estado<select name="state"><option value="">Todos</option>${['active','complete','beta','demo','paused','experimental'].map(v=>`<option ${qs.get('state')===v?'selected':''}>${STATE_LABELS[v]||v}</option>`).join('')}</select></label><label>Orden<select name="sort">${[['recent','Recientes'],['popular','Más consultados'],['rating','Valoración'],['updated','Actualización']].map(([v,l])=>`<option value="${v}" ${qs.get('sort')===v?'selected':''}>${l}</option>`).join('')}</select></label><button>Aplicar</button></form>${data.items.length?`<div class="grid">${data.items.map(itemCard).join('')}</div>`:'<p>No hay fichas para esta selección. Prueba otra búsqueda o <a href="/solicitudes">propón un proyecto</a>.</p>'}${pages>1?`<nav class="pagination" aria-label="Paginación">${page>1?`<a href="${esc(link(page-1))}">← Anterior</a>`:''}<span>Página ${page} de ${pages}</span>${page<pages?`<a href="${esc(link(page+1))}">Siguiente →</a>`:''}</nav>`:''}<div class="section-head"><h2>Rutas de exploración</h2></div><ul class="editorial-list"><li><a href="/emuladores">El directorio de emuladores</a> — proyectos, sistemas y enlaces de referencia.</li><li><a href="/guias">Guías del archivo</a> — antes de instalar, distingue juego, motor y recursos.</li><li><a href="/solicitudes">¿Qué falta aquí?</a> — propone un juego o una fuente.</li></ul>`;
 $('#catalogFilters').onsubmit=e=>{e.preventDefault();const p=new URLSearchParams(qs);for(const [k,v]of new FormData(e.target)){v?p.set(k,v):p.delete(k);}p.delete('page');navigate('/?'+p);};
}

/* ---------- FICHA DE JUEGO ---------- */
async function gamePage(slug) {
  app.innerHTML = `<p class="spinner">Cargando ficha…</p>`;
  const g = await api('/api/games/'+encodeURIComponent(slug)).catch(()=>null);
  if (!g) { app.innerHTML = `<h1>Juego no encontrado</h1><p>Puede que la ficha se haya retirado. <a href="/" data-route>Vuelve al catálogo</a>.</p>`; return; }
  document.title = `${g.title} — PixelArchivo`;
  const dead = g.download_status === 'dead';
  selectedRating=0;
  const gallery=JSON.parse(g.gallery||'[]').filter(safeMedia);
  const comments = await api(`/api/games/${encodeURIComponent(slug)}/comments?sort=${commentSort}`).catch(()=>[]);
  const commentHtml = c => `<div class="comment" id="c${c.id}">
    <div class="head"><span class="author">${esc(c.author)}</span>${c.rating?`<span class="stars">${'★'.repeat(c.rating)}<span class="off">${'★'.repeat(5-c.rating)}</span></span>`:''}<span class="date">${fmtDate(c.created_at)}</span></div>
    <p>${esc(c.text)}</p>
    <div class="actions"><button data-helpful="${c.id}" style="background:none;border:none;color:var(--accent-d);padding:0">Útil (${c.helpful||0})</button>
    <button data-reply="${c.id}" style="background:none;border:none;color:var(--accent-d);padding:0">Responder</button>
    <button data-report="${c.id}" style="background:none;border:none;color:var(--muted);padding:0">Reportar</button></div>
    <div class="replies">${(c.replies||[]).map(commentHtml).join('')}</div></div>`;
  app.innerHTML = `
  <p class="crumbs"><a href="/" data-route>Catálogo</a> / ${(g.platform_slugs||[]).map(s=>`<a href="/consola/${esc(s)}">${esc(PLATFORMS.find(p=>p.slug===s)?.name||s)}</a>`).join(' / ')} / <strong>${esc(g.title)}</strong></p>
  <div class="ficha">
    <div>${cover(g)}
      <div class="gallery">${gallery.map(src=>`<a href="${esc(src)}" target="_blank" rel="noopener"><img src="${esc(src)}" alt="Captura de ${esc(g.title)}" loading="lazy"></a>`).join('')}</div><p class="small muted">Imágenes de referencia. <a href="/creditos.html">Fuentes y créditos</a>.</p></div>
    <div>
      <h1>${esc(g.title)}</h1>
      <div class="meta-line"><span class="badge">${esc(g.console)}</span><span>${stars(g.avg_rating)} (${g.ratings_count||0} valoraciones)</span><span>${g.views||0} visitas</span></div>
      ${g.description.split('\n').map(p=>`<p>${esc(p)}</p>`).join('')}
      ${g.history?`<h3>Historia del juego</h3><p>${esc(g.history)}</p>`:''}
      ${adSlot('game','Ficha de juego')}
      <div class="download-box">
        <h3>Fuente y descarga</h3>
        ${dead ? `<p class="error">El enlace de descarga está caído. Lo estamos revisando; el botón queda desactivado hasta confirmarlo.</p>
          <span class="btn disabled">Descarga no disponible</span>
          <p class="small"><button data-reportlink style="background:none;border:none;color:var(--accent-d);padding:0;text-decoration:underline">Reportar enlace caído</button> · Fuente registrada: ${esc(g.download_source||'—')}</p>`
        : g.download_url ? `<p>Fuente: <strong>${esc(g.download_source||'Fuente externa')}</strong>. ${g.source_kind==='official'?'Proyecto oficial.':'Fuente independiente / comunitaria.'} ${g.manual_upload?'Añadido manualmente por el propietario; no comprobado por HTTP.':'Accesibilidad revisada, no garantía de seguridad, licencia ni funcionamiento.'}</p>
          <a class="btn" href="${esc(g.download_url)}" target="_blank" rel="noopener noreferrer nofollow">${({project:'Visitar proyecto ↗',download_page:'Abrir página de descarga ↗',direct:'Abrir archivo externo ↗',information:'Consultar información ↗'})[g.link_kind]||'Abrir fuente externa ↗'}</a>
          <p class="small muted">Si el enlace no funciona, <button data-reportlink style="background:none;border:none;color:var(--accent-d);padding:0;text-decoration:underline">repórtalo</button> y lo revisamos.</p>`
        : `<p class="muted">La fuente está pendiente de comprobación. El enlace permanece oculto hasta obtener una respuesta válida; no mostramos descargas sin verificar.</p>`}
      </div>
      ${gameRelationsHtml(g)}<aside class="specs"><h3>Ficha técnica</h3><dl>
        ${[['Plataformas',platformNames(g)],['Plataforma original',g.original_platform],['Versión',g.version],['Tipo',TYPE_LABELS[g.project_type]||g.project_type],['Estado',STATE_LABELS[g.project_state]||g.project_state],['Género',g.genre],['Requisitos',g.requirements],['Desarrollador',g.developer],['Año',g.year],['Idioma',g.language],['Formato',g.format],['Tamaño',g.size],['Compatibilidad',g.compatibility],['Emulador recomendado',g.emulator],['Instalación',g.install_notes],['Créditos',g.credits],['Etiquetas',g.tags]].filter(r=>r[1]).map(r=>`<div class="row"><dt>${r[0]}</dt><dd>${esc(r[1])}</dd></div>`).join('')}
      </dl></aside>
    </div>
  </div>
  <div class="section-head"><h2><span class="num">05</span>Juegos relacionados</h2></div>
  <div class="grid">${(g.related||[]).map(itemCard).join('') || '<div class="empty">Sin relacionados por ahora.</div>'}</div>
  <div class="section-head"><h2><span class="num">06</span>Comentarios (${g.comments_count||0})</h2></div>
  <div class="sortbar"><span>Ordenar:</span><button data-sort="recent" class="${commentSort==='recent'?'active':''}">Recientes</button><button data-sort="popular" class="${commentSort==='popular'?'active':''}">Populares</button></div>
  <div id="comments">${comments.map(commentHtml).join('') || '<div class="empty">Nadie ha comentado todavía. Sé la primera persona en dejar una nota.</div>'}</div>
  <form class="comment-form" id="commentForm">
    <h3>Deja tu comentario</h3>
    <label for="commentAuthor">Tu nombre *</label><input id="commentAuthor" type="text" name="author" required maxlength="60" placeholder="Ej.: RetroNico">
    <label>Valoración (1 a 5 estrellas)</label>
    <div class="rate-stars" id="rateStars">${[1,2,3,4,5].map(n=>`<button type="button" data-v="${n}" aria-label="${n} estrellas">★</button>`).join('')}</div>
    <label for="commentText">Comentario *</label><textarea id="commentText" name="text" required maxlength="2000" placeholder="¿Cómo se ve en emulador? ¿Merece la pena?"></textarea>
    <input type="text" name="website" class="hp" tabindex="-1" autocomplete="off">
    <input type="hidden" name="parent_id" id="parentId">
    <p><button class="btn" type="submit">Publicar comentario</button> <span id="commentMsg"></span></p>
  </form>`;
  // Eventos ficha
  $('#rateStars').addEventListener('click', e => { const s=e.target.closest('[data-v]'); if(!s) return; selectedRating=+s.dataset.v; $$('#rateStars [data-v]').forEach(x=>x.classList.toggle('on', +x.dataset.v<=selectedRating)); });
  $$('.sortbar button').forEach(b=>b.addEventListener('click',()=>{ commentSort=b.dataset.sort; gamePage(slug); }));
  $('#comments').addEventListener('click', async e => {
    const h=e.target.closest('[data-helpful]'), r=e.target.closest('[data-reply]'), rp=e.target.closest('[data-report]');
    if (h) { await api(`/api/comments/${h.dataset.helpful}/helpful`,{method:'POST'}).catch(()=>{}); gamePage(slug); }
    if (r) { $('#parentId').value=r.dataset.reply; $('#commentForm').scrollIntoView({behavior:'smooth'}); }
    if (rp) { await api(`/api/comments/${rp.dataset.report}/report`,{method:'POST',body:JSON.stringify({reason:'Reportado por un lector'})}).catch(()=>{}); alert('Gracias. Revisaremos ese comentario.'); }
  });
  const rl = $('[data-reportlink]');
  if (rl) rl.addEventListener('click', async ()=>{ await api(`/api/games/${encodeURIComponent(slug)}/report-link`,{method:'POST'}).catch(()=>{}); alert('Gracias por avisar. Revisaremos el enlace.'); });
  $('#commentForm').addEventListener('submit', async e => {
    e.preventDefault();
    const f = new FormData(e.target);
    const msg = $('#commentMsg');
    try {
      await api(`/api/games/${encodeURIComponent(slug)}/comments`,{method:'POST',body:JSON.stringify({author:f.get('author'),text:f.get('text'),rating:selectedRating||null,parent_id:f.get('parent_id')||null,website:f.get('website')})});
      msg.innerHTML = '<span class="ok-msg">Publicado. Gracias por participar.</span>'; selectedRating=0; setTimeout(()=>gamePage(slug),700);
    } catch(err) { msg.innerHTML = `<span class="error">${esc(err.message)}</span>`; }
  });
}

/* ---------- SOLICITUDES ---------- */
async function requestsPage() {
  app.innerHTML = `<p class="spinner">Cargando solicitudes…</p>`;
  const reqs = await api('/api/requests').catch(()=>[]);
  const statusLabel = {pending:'Pendiente',reviewing:'En revisión',added:'Añadido',rejected:'Rechazado'};
  app.innerHTML = `<h1>Solicitudes de juegos</h1>
  <p class="lede">¿No encuentras un juego? Puedes solicitarlo o dejar una sugerencia. Las solicitudes no se publican automáticamente: las revisamos una a una. Vota las que más quieres y las priorizamos.</p>
  <form class="box" id="reqForm">
    <h3>Pedir un juego</h3>
    <div class="form-grid">
      <div><label>Nombre del juego *</label><input type="text" name="game_name" required maxlength="120" placeholder="Ej.: Silent Hill 2"></div>
      <div><label>Consola *</label><select name="console" required><option value="">Elige…</option>${CONSOLES.map(c=>`<option>${esc(c)}</option>`).join('')}</select></div>
      <div class="full"><label>Fuente legítima sugerida (opcional)</label><input type="url" name="source_url" placeholder="https://sitio-oficial.com/"></div>
      <div class="full"><label>Comentario (opcional)</label><textarea name="comment" maxlength="500" placeholder="¿Alguna versión concreta? ¿Fuente legítima que conozcas?"></textarea></div>
    </div>
    <input type="text" name="website" class="hp" tabindex="-1" autocomplete="off">
    <p><button class="btn" type="submit">Enviar solicitud</button> <span id="reqMsg"></span></p>
  </form>
  <div class="section-head"><h2><span class="num">07</span>Solicitudes de la comunidad</h2></div>
  ${reqs.map(r=>`<div class="request-row"><div class="votes"><strong>${r.votes}</strong><button data-vote="${r.id}">Votar</button></div>
    <div><strong>${esc(r.game_name)}</strong> · ${esc(r.console)} <span class="status ${r.status}">${statusLabel[r.status]||r.status}</span>
    ${r.comment?`<p class="small muted">${esc(r.comment)}</p>`:''}<p class="small muted">${fmtDate(r.created_at)}</p></div></div>`).join('') || '<div class="empty">Aún no hay solicitudes. Sé la primera.</div>'}`;
  $('#reqForm').addEventListener('submit', async e => {
    e.preventDefault(); const f=new FormData(e.target);
    try { await api('/api/requests',{method:'POST',body:JSON.stringify({game_name:f.get('game_name'),console:f.get('console'),comment:f.get('comment'),source_url:f.get('source_url'),website:f.get('website')})});
      $('#reqMsg').innerHTML='<span class="ok-msg">Recibida. La revisaremos antes de publicarla.</span>'; setTimeout(requestsPage,800);
    } catch(err){ $('#reqMsg').innerHTML=`<span class="error">${esc(err.message)}</span>`; }
  });
  $$('.request-row [data-vote]').forEach(btn=>btn.addEventListener('click', async e => {
    const b=e.target.closest('[data-vote]'); if(!b) return;
    try { await api(`/api/requests/${b.dataset.vote}/vote`,{method:'POST'}); requestsPage(); }
    catch(err){ alert(err.message); }
  }));
}

/* ---------- ADMIN ---------- */
async function adminPage(path) {
  const me = await api('/api/admin/me').catch(()=>null);
  if (!me) return adminLogin();
  const tab = (path.split('/')[2] || 'dashboard');
  CSRF=me.csrf;
  const tabs = [['dashboard','Panel'],['games','Juegos'],['new','Añadir juego'],['media','Imágenes'],['comments','Comentarios'],['requests','Solicitudes'],['links','Enlaces'],['automation','Automatización'],['jobs','Tareas'],['consoles','Plataformas'],['emulators','Emuladores'],['recommendations','Directorios'],['guides','Guías'],['discovery-sources','Fuentes'],['discovery','Descubrimiento'],['ads','Publicidad'],['audit','Historial']];
  app.innerHTML = `<div class="admin-wrap"><h1>Administración</h1>
  <p class="muted small">Sesión: ${esc(me.email)} · <button id="logoutBtn" style="background:none;border:none;color:var(--accent-d);padding:0;text-decoration:underline">Cerrar sesión</button></p>
  <div class="admin-grid"><nav class="admin-side">${tabs.map(t=>`<a href="/admin/${t[0]}" data-route class="${tab===t[0]?'active':''}">${t[1]}</a>`).join('')}</nav>
  <section id="adminBody"><p class="spinner">Cargando…</p></section></div></div>`;
  $('#logoutBtn').addEventListener('click', async ()=>{ await api('/api/admin/logout',{method:'POST'}).catch(()=>{}); navigate('/admin'); });
  const body = $('#adminBody');
  if (RESOURCE_SCHEMAS[tab]) return adminResource(body,tab);
  if(tab==='discovery')return adminDiscovery(body);
  if (tab==='dashboard') return adminDashboard(body);
  if (tab==='games') return adminGames(body);
  if (tab==='new') return adminGameForm(body, null);
  if (tab==='media') return adminMedia(body);
  if (tab==='comments') return adminComments(body);
  if (tab==='requests') return adminRequests(body);
  if (tab==='links') return adminLinks(body);
  if (tab==='automation') return adminAutomation(body);
  if (tab==='ads') return adminAds(body);
  if (tab==='audit') return adminAudit(body);
  if (tab==='jobs') return adminJobs(body);
  return adminDashboard(body);
}
function adminLogin() {
  app.innerHTML = `<h1>Administración</h1><p class="lede">Zona privada. Solo el propietario puede entrar.</p>${window.self!==window.top?'<div class="notice info">Si la vista incrustada bloquea las cookies, <a href="/admin" target="_blank" rel="noopener">abre administración en una pestaña nueva</a>.</div>':''}
  <form class="box" id="loginForm" style="max-width:440px">
    <label>Correo</label><input type="email" name="email" required autocomplete="username">
    <label>Contraseña</label><input type="password" name="password" required autocomplete="current-password">
    <label>Código 2FA (obligatorio)</label><input type="text" name="totp" inputmode="numeric" placeholder="6 dígitos" pattern="[0-9]{6}" required>
    <p><button class="btn" type="submit">Entrar</button> <span id="loginMsg"></span></p>
  </form>`;
  $('#loginForm').addEventListener('submit', async e => {
    e.preventDefault(); const f=new FormData(e.target);
    try { await api('/api/admin/login',{method:'POST',body:JSON.stringify({email:f.get('email'),password:f.get('password'),totp:f.get('totp')})}); navigate('/admin/dashboard'); }
    catch(err){ $('#loginMsg').innerHTML=`<span class="error">${esc(err.message)}</span>`; }
  });
}
async function adminDashboard(body) {
  const s = await api('/api/admin/stats').catch(()=>null);
  if (!s) return;
  const notifs = await api('/api/admin/notifications').catch(()=>[]);
  body.innerHTML = `<h2>Panel</h2>
  <div class="stat-grid">
    <div class="stat"><strong>${s.total}</strong><span>Juegos publicados</span></div>
    <div class="stat"><strong>${s.drafts}</strong><span>Borradores</span></div>
    <div class="stat"><strong>${s.comments}</strong><span>Comentarios</span></div>
    <div class="stat"><strong>${s.reported}</strong><span>Reportados</span></div>
    <div class="stat"><strong>${s.requests}</strong><span>Solicitudes pendientes</span></div>
    <div class="stat"><strong>${s.deadLinks}</strong><span>Enlaces caídos</span></div>
    <div class="stat"><strong>${s.views}</strong><span>Visitas a fichas</span></div>
    <div class="stat"><strong>${s.unread}</strong><span>Avisos sin leer</span></div>
  </div>
  ${s.deadLinks?`<div class="notice">Hay ${s.deadLinks} enlace(s) caído(s). El botón de descarga está desactivado en esas fichas hasta sustituir la fuente. Revisa la pestaña <a href="/admin/links" data-route>Enlaces</a>.</div>`:''}
  <h3>Más vistos</h3><table class="data"><tr><th>Juego</th><th>Visitas</th></tr>${s.top.map(t=>`<tr><td><a href="/juego/${esc(t.slug)}" data-route>${esc(t.title)}</a></td><td>${t.views}</td></tr>`).join('')}</table>
  <h3 style="margin-top:20px">Avisos</h3>${notifs.map(n=>`<div class="notice ${n.read?'info':'ok'}">${esc(n.message)} <span class="small muted">${fmtDate(n.created_at)}</span></div>`).join('')||'<p class="muted">Sin avisos.</p>'}
  <p><button class="btn secondary small" id="markRead">Marcar avisos como leídos</button></p>
  <h3>Últimas comprobaciones de enlaces</h3><table class="data"><tr><th>Juego</th><th>Estado</th><th>Nota</th><th>Fecha</th></tr>${s.recentChecks.map(c=>`<tr><td>${esc(c.title||'')}</td><td>${c.ok?'OK':'Fallo '+c.http_status}</td><td>${esc(c.note||'')}</td><td>${fmtDate(c.checked_at)}</td></tr>`).join('')||'<tr><td colspan="4">Aún no se ha comprobado ningún enlace.</td></tr>'}</table>`;
  $('#markRead').addEventListener('click', async ()=>{ await api('/api/admin/notifications/read',{method:'POST'}); adminDashboard(body); });
}
async function adminGames(body) {
  const games = await api('/api/admin/games').catch(()=>[]);
  body.innerHTML = `<h2>Juegos</h2><p><a class="btn small" href="/admin/new" data-route>Añadir juego</a></p>
  <table class="data"><tr><th>Título</th><th>Consola</th><th>Estado</th><th>Enlace</th><th></th></tr>
  ${games.map(g=>`<tr><td><a href="/juego/${esc(g.slug)}" data-route>${esc(g.title)}</a></td><td>${esc(g.console)}</td><td>${g.status==='archived'?'Archivado':g.status==='draft'?'Borrador':'Publicado'}</td><td>${g.download_status==='dead'?'<span class="error">Caído</span>':(g.download_url?'OK':'—')}</td>
  <td><button class="btn secondary small" data-edit="${g.id}">Editar</button> <button class="btn secondary small" data-archive="${g.id}" data-restore="${g.status==='archived'}">${g.status==='archived'?'Restaurar':'Archivar'}</button> <button class="btn danger small" data-del="${g.id}">Eliminar</button></td></tr>`).join('')}</table>`;
  $('table',body)?.addEventListener('click', async e => {
    const ar=e.target.closest('[data-archive]');if(ar){await api('/api/admin/games/'+ar.dataset.archive+'/archive',{method:'POST',body:JSON.stringify({restore:ar.dataset.restore==='true'})});return adminGames(body);}
    const ed=e.target.closest('[data-edit]'), del=e.target.closest('[data-del]');
    if (ed) { const g=games.find(x=>x.id==ed.dataset.edit); adminGameForm(body, g); }
    if (del && confirm('¿Eliminar este juego y sus comentarios?')) { await api(`/api/admin/games/${del.dataset.del}`,{method:'DELETE'}); adminGames(body); }
  });
}
async function adminGameForm(body, g) {
  const isEdit = !!g; const emulators=await api('/api/admin/emulators'),rels=g?await api('/api/admin/games/'+g.id+'/relations'):{emulators:[],links:[]};
  body.innerHTML = `<h2>${isEdit?'Editar':'Añadir'} juego</h2>${g && !g.source_authorized?'<div class="notice info">Borrador sin fuente autorizada. Revisa sus textos, idioma, formato y compatibilidad antes de publicar; los datos iniciales no sustituyen una comprobación editorial.</div>':''}
  <p class="notice info">Guardar publica inmediatamente. La URL se conserva sin comprobar HTTP y esta ficha queda excluida de la revisión diaria. Para retirarla, usa Archivar en la lista.</p><form class="box" id="gameForm"><div class="form-grid">${gameExtraFields(g,emulators,rels)}
    <div><label>Título *</label><input name="title" required value="${esc(g?.title||'')}"></div>
    <div><label>Consola *</label><select name="console" required>${CONSOLES.map(c=>`<option ${g?.console===c?'selected':''}>${esc(c)}</option>`).join('')}</select></div>
    <div><label>Desarrollador</label><input name="developer" value="${esc(g?.developer||'')}"></div>
    <div><label>Año</label><input name="year" type="number" value="${g?.year||''}"></div>
    <div><label>Idioma</label><input name="language" value="${esc(g?.language||'')}"></div>
    <div><label>Formato</label><input name="format" value="${esc(g?.format||'')}" placeholder="CD-ROM (BIN/CUE), ROM, ISO…"></div>
    <div><label>Tamaño</label><input name="size" value="${esc(g?.size||'')}"></div>
    <div><label>Compatibilidad</label><input name="compatibility" value="${esc(g?.compatibility||'')}"></div>
    <div><label>Emulador recomendado</label><input name="emulator" value="${esc(g?.emulator||'')}"></div>
    <div><label>URL principal externa</label><input name="download_url" value="${esc(g?.download_url||'')}" placeholder="https://…"></div>
    <div><label>Fuente</label><input name="download_source" value="${esc(g?.download_source||'')}"></div>
    <div><label>Créditos</label><input name="credits" value="${esc(g?.credits||'')}"></div>
    <div><label>Etiquetas (separadas por comas)</label><input name="tags" value="${esc(g?.tags||'')}"></div>
    <div class="full"><label>Portada (local o Supabase Storage)</label><input name="cover_url" value="${esc(g?.cover_url||'')}" placeholder="/media/imagen.jpg"><input type="file" id="coverFile" accept="image/jpeg,image/png,image/webp"><button type="button" class="btn secondary small" id="uploadCover">Subir portada</button></div>
    <div class="full"><label>Galería (una URL de imagen subida por línea)</label><textarea name="gallery">${esc(JSON.parse(g?.gallery||'[]').join('\n'))}</textarea><input type="file" id="galleryFile" multiple accept="image/jpeg,image/png,image/webp"><button type="button" class="btn secondary small" id="uploadGallery">Añadir imágenes</button></div>
    <div><label>Tipo de enlace</label><select name="download_kind"><option value="official" ${g?.download_kind!=='direct'?'selected':''}>Página externa (campo heredado)</option><option value="direct" ${g?.download_kind==='direct'?'selected':''}>Archivo externo (campo heredado)</option></select></div>
    <div class="checks"><label><input type="checkbox" name="source_authorized" ${g?.source_authorized?'checked':''}> He revisado editorialmente la fuente (no implica que sea oficial)</label></div>
    <div><label>Color de portada</label><input name="cover_color" type="color" value="${esc(g?.cover_color||'#2F5D50')}"></div>
    <div><label>Acento de portada</label><input name="cover_accent" type="color" value="${esc(g?.cover_accent||'#D9A441')}"></div>
    <div class="full"><label>Descripción</label><textarea name="description">${esc(g?.description||'')}</textarea></div>
    <div class="full"><label>Historia del juego</label><textarea name="history">${esc(g?.history||'')}</textarea></div>
    <div class="full"><label>Requisitos de instalación</label><textarea name="install_notes">${esc(g?.install_notes||'')}</textarea></div>
    <div class="full"><label>Descripción SEO (máx. 155 caracteres)</label><input name="seo_description" maxlength="155" value="${esc(g?.seo_description||'')}"></div>
    <p class="small muted full">Esta ficha se publicará al guardar. Para ocultarla después, usa Archivar en la lista de juegos.</p>
  </div>
  <p><button class="btn" type="submit">${isEdit?'Guardar cambios':'Publicar juego'}</button>
  <button class="btn secondary" type="button" id="aiBtn">Generar textos con IA</button> <span id="gameMsg"></span></p></form>
  <div id="aiOut"></div>`;
  const upload = async (file) => {
    if(file.size>3*1024*1024)throw new Error('La imagen debe pesar menos de 3 MB.');
    const f=new FormData(); f.append('image',file);
    const r=await fetch('/api/admin/media',{method:'POST',headers:{'x-csrf-token':CSRF},body:f}); const j=await r.json(); if(!r.ok) throw new Error(j.error); return j.url;
  };
  $('#uploadCover').onclick=async()=>{try {const file=$('#coverFile').files[0];if(!file)return;$('#gameForm').elements.cover_url.value=await upload(file);}catch(e){alert(e.message);}};
  $('#uploadGallery').onclick=async()=>{try {for(const file of $('#galleryFile').files){ const el=$('#gameForm').elements.gallery;el.value+=(el.value?'\n':'')+await upload(file); }}catch(e){alert(e.message);}};
  $('#aiBtn').addEventListener('click', async () => {
    const f=new FormData($('#gameForm'));
    const btn=$('#aiBtn');btn.disabled=true;
    let out;try{out=await api('/api/admin/ai-assist',{method:'POST',body:JSON.stringify(Object.fromEntries(f))});}catch(e){$('#aiOut').innerHTML=`<div class="notice">${esc(e.message)}</div>`;}finally{btn.disabled=false;}
    if (!out) return;
    $('#aiOut').innerHTML = `<div class="notice info"><strong>${out.provider==='gemini'?'Asistente Gemini':'Plantilla sin IA'}</strong> ${esc(out.warning||'Revisa los hechos antes de aplicar.')}<br><strong>Título SEO:</strong> ${esc(out.seo_title||'')}<br><strong>Intro:</strong> ${esc(out.intro||'')}<br><strong>SEO:</strong> ${esc(out.seo_description||'')}<br><button class="btn secondary small" id="applyAi">Aplicar descripción y SEO</button></div>`;
    $('#applyAi').addEventListener('click', ()=>{ $('#gameForm').description.value=out.description||''; $('#gameForm').seo_description.value=out.seo_description||''; });
  });
  $('#gameForm').addEventListener('submit', async e => {
    e.preventDefault(); const f=new FormData(e.target); const data=Object.fromEntries(f);
    data.platform_slugs=f.getAll('platform_slugs');data.emulators=(data.emulator_order||'').split(',').map(x=>Number(x.trim())).filter(Boolean).map(id=>({id}));delete data.emulator_order;try{data.links=JSON.parse(data.external_links||'[]');}catch{$('#gameMsg').textContent='Enlaces: JSON inválido';return;}delete data.external_links;
    data.year = data.year ? Number(data.year) : null;
    data.gallery=JSON.stringify((data.gallery||'').split('\n').map(x=>x.trim()).filter(Boolean));
    data.source_authorized=!!f.get('source_authorized');
    try {
      if (isEdit) await api(`/api/admin/games/${g.id}`,{method:'PUT',body:JSON.stringify(data)});
      else await api('/api/admin/games',{method:'POST',body:JSON.stringify(data)});
      $('#gameMsg').innerHTML='<span class="ok-msg">Guardado.</span>'; setTimeout(()=>navigate('/admin/games'),700);
    } catch(err){ $('#gameMsg').innerHTML=`<span class="error">${esc(err.message)}</span>`; }
  });
}
async function adminComments(body) {
  const cs = await api('/api/admin/comments').catch(()=>[]);
  body.innerHTML = `<h2>Comentarios</h2><table class="data"><tr><th>Juego</th><th>Autor</th><th>Texto</th><th>Estado</th><th></th></tr>
  ${cs.map(c=>`<tr><td>${esc(c.game_title)}</td><td>${esc(c.author)}${c.rating?` · ${c.rating}★`:''}</td><td>${esc(c.text)}${c.reports?`<p class="error small">Reportes: ${esc(c.reports)}</p>`:''}</td><td>${c.status}</td>
  <td><button class="btn secondary small" data-mod="show" data-id="${c.id}">Mostrar</button> <button class="btn secondary small" data-mod="hide" data-id="${c.id}">Ocultar</button> <button class="btn danger small" data-mod="delete" data-id="${c.id}">Borrar</button> <button class="btn secondary small" data-mod="block" data-id="${c.id}">Bloquear conexión</button> <button class="btn secondary small" data-mod="unblock" data-id="${c.id}">Desbloquear</button></td></tr>`).join('')||'<tr><td colspan="5">Sin comentarios.</td></tr>'}</table>`;
  $('table',body)?.addEventListener('click', async e => { const b=e.target.closest('[data-mod]'); if(!b) return; await api(`/api/admin/comments/${b.dataset.id}/moderate`,{method:'POST',body:JSON.stringify({action:b.dataset.mod})}); adminComments(body); });
}
async function adminRequests(body) {
  const rs = await api('/api/admin/requests').catch(()=>[]);
  body.innerHTML = `<h2>Solicitudes</h2><table class="data"><tr><th>Juego</th><th>Consola</th><th>Votos</th><th>Estado</th><th></th></tr>
  ${rs.map(r=>`<tr><td>${esc(r.game_name)}<br><span class="small muted">${esc(r.comment||'')}${r.source_url?`<br><a href="${esc(r.source_url)}" target="_blank" rel="noopener">Fuente sugerida ↗</a>`:''}</span></td><td>${esc(r.console)}</td><td>${r.votes}</td><td>${r.status}</td>
  <td>${['pending','reviewing','added','rejected'].map(s=>`<button class="btn secondary small" data-st="${s}" data-id="${r.id}">${s}</button>`).join(' ')}</td></tr>`).join('')||'<tr><td colspan="5">Sin solicitudes.</td></tr>'}</table>`;
  $('table',body)?.addEventListener('click', async e => { const b=e.target.closest('[data-st]'); if(!b) return; await api(`/api/admin/requests/${b.dataset.id}/status`,{method:'POST',body:JSON.stringify({status:b.dataset.st})}); adminRequests(body); });
}
async function adminLinks(body) {
  const checks = await api('/api/admin/link-checks');
  body.innerHTML = `<h2>Verificación de enlaces</h2><p class="muted small">Netlify programa un lote diario a las 08:15 UTC. Cada enlace se revisa cuando supera 24 horas; por defecto se procesan hasta 20 por lote. Se excluyen las fichas manuales. Se archiva solo si todas las fuentes devuelven 404/410 en tres revisiones diarias consecutivas; un timeout o 403 no retira la ficha.</p><p><button class="btn" id="checkNow">Encolar revisión de enlaces vencidos</button> <span id="checkMsg"></span></p><p><a href="/admin/jobs" data-route>Ver progreso y resultados de las tareas ↗</a></p><table class="data"><tr><th>Juego</th><th>HTTP</th><th>Resultado</th><th>Nota</th><th>Fecha</th></tr>${checks.map(c=>`<tr><td>${esc(c.title)}</td><td>${c.http_status||'—'}</td><td>${c.ok?'OK':'Revisión'}</td><td>${esc(c.note||'')}</td><td>${fmtDate(c.checked_at)}</td></tr>`).join('')||'<tr><td colspan="5">Todavía no hay comprobaciones.</td></tr>'}</table>`;
  $('#checkNow').onclick=async()=>{
    const btn=$('#checkNow');btn.disabled=true;
    try{const r=await api('/api/admin/check-links',{method:'POST'});$('#checkMsg').textContent=r.note;}catch(e){$('#checkMsg').textContent=e.message;}finally{btn.disabled=false;}
  };
}
async function adminAutomation(body) {
  const d = await api('/api/admin/automation').catch(()=>null);
  if (!d) return;
  body.innerHTML = `<h2>Automatización de contenido</h2>
  <div class="notice info">El sistema rota fuentes públicas RSS/Atom, GitHub, directorios y, opcionalmente, YouTube. Deduplica por título, versión y plataformas. Solo publica automáticamente si activas el permiso global y el de la fuente, hay evidencia explícita de identidad/plataforma y queda cuota. Gemini es opcional: si falla, conserva la descripción factual y el enlace. Un vídeo solo genera una referencia para revisión.</div>
  <form class="box" id="autoForm"><div class="checks">
    <label><input type="checkbox" name="enabled" ${d.config.enabled?'checked':''}> Automatización activada</label>
    <label><input type="checkbox" name="auto_publish" ${d.config.auto_publish?'checked':''}> Permitir publicación automática con fuente comprobada (Gemini no obligatorio)</label>
    <label>Máximo de publicaciones al día (1–100) <input type="number" name="max_per_day" min="1" max="100" value="${d.config.max_per_day}" style="width:80px"></label>
  <label>Fuentes por ejecución (1–10)<input type="number" name="sources_per_run" min="1" max="10" value="${d.config.sources_per_run||5}"></label><label>Candidatos por ejecución (1–30)<input type="number" name="candidates_per_run" min="1" max="30" value="${d.config.candidates_per_run||12}"></label></div><p><button class="btn" type="submit">Guardar configuración</button> <button class="btn secondary" type="button" id="runNow">Ejecutar ahora</button> <span id="autoMsg"></span></p>
  <p class="small muted">Último intento: ${fmtDate(d.config.last_run)||'—'} · YouTube: ${d.integrations.youtube?'configurado':'sin clave'} · IA: ${d.integrations.ai?'Gemini configurado':'plantilla sin IA'}</p></form>
  <p><a href="/admin/discovery" data-route>Ver candidatos nuevos, contadores y errores</a> · <a href="/admin/discovery-sources" data-route>Administrar fuentes</a></p><h3>Historial heredado de candidatos</h3><table class="data"><tr><th>Título</th><th>Consola</th><th>Vídeo</th><th>Estado</th><th>Nota</th></tr>
  ${d.candidates.map(c=>`<tr><td>${esc(c.title)}</td><td>${esc(c.console)}</td><td>${c.youtube_url?`<a href="${esc(c.youtube_url)}" target="_blank" rel="noopener">Ver</a>`:'—'}</td><td>${c.status}</td><td>${esc(c.note||'')}</td></tr>`).join('')||'<tr><td colspan="5">Sin candidatos todavía. Activa la automatización o ejecuta una búsqueda.</td></tr>'}</table>`;
  $('#autoForm').addEventListener('submit', async e => { e.preventDefault(); const f=new FormData(e.target);
    await api('/api/admin/automation/config',{method:'POST',body:JSON.stringify({enabled:!!f.get('enabled'),auto_publish:!!f.get('auto_publish'),max_per_day:Number(f.get('max_per_day')),sources_per_run:Number(f.get('sources_per_run')),candidates_per_run:Number(f.get('candidates_per_run'))})});
    $('#autoMsg').innerHTML='<span class="ok-msg">Guardado.</span>'; });
  $('#runNow').addEventListener('click', async () => {
    const btn=$('#runNow');btn.disabled=true;
    try{const r=await api('/api/admin/automation/run',{method:'POST'});$('#autoMsg').textContent=r.note;}catch(e){$('#autoMsg').textContent=e.message;}finally{btn.disabled=false;}
  });
  body.insertAdjacentHTML('beforeend','<p><a href="/admin/jobs" data-route>Ver tareas en cola y resultados ↗</a></p><p class="small muted">Horario automático: 07:15 UTC. La cuota cuenta publicaciones, no intentos. Consulta Descubrimiento para ver contadores e incidencias. Solo se programan en el despliegue publicado de Netlify.</p>');

}
async function adminAds(body) {
  const cfg = await api('/api/config').catch(e=>{SETUP_ERROR=e.message;return null;});
  body.innerHTML = `<h2>Publicidad (Monetag)</h2>
  <p class="muted small">Los anuncios nunca se confunden con el botón de descarga ni interfieren con los comentarios. Activa o desactiva cada ubicación. Zonas instaladas: Vignette 12438831 e In-Page Push 12438826. No son banners: no se reserva un espacio ficticio ni se atribuyen impresiones. La zona 12438820 del service worker es de verificación y es distinta. Los scripts solo se cargan una vez en ubicaciones activas, nunca en administración. Los formatos y la entrega final dependen de Monetag.</p>
  <form class="box" id="adsForm"><div class="checks"><label><input type="checkbox" name="vignette" ${cfg?.ads.vignette?'checked':''}> Vignette</label><label><input type="checkbox" name="in_page_push" ${cfg?.ads.in_page_push?'checked':''}> In-Page Push</label>
    <label><input type="checkbox" name="home" ${cfg?.ads.home?'checked':''}> Portada</label>
    <label><input type="checkbox" name="game" ${cfg?.ads.game?'checked':''}> Fichas de juegos</label>
    <label><input type="checkbox" name="article" ${cfg?.ads.article?'checked':''}> Artículos</label>
  </div><p><button class="btn" type="submit">Guardar</button> <span id="adsMsg"></span></p></form>`;
  $('#adsForm').addEventListener('submit', async e => { e.preventDefault(); const f=new FormData(e.target);
    await api('/api/admin/ads',{method:'POST',body:JSON.stringify({home:!!f.get('home'),game:!!f.get('game'),article:!!f.get('article'),vignette:!!f.get('vignette'),in_page_push:!!f.get('in_page_push')})});
    ADS={home:!!f.get('home'),game:!!f.get('game'),article:!!f.get('article'),vignette:!!f.get('vignette'),in_page_push:!!f.get('in_page_push')};
    $('#adsMsg').innerHTML='<span class="ok-msg">Guardado.</span>'; });
}
async function adminMedia(body){
 const files=await api('/api/admin/media');
 body.innerHTML=`<h2>Imágenes en Supabase</h2><p class="small muted">Sube nuevas imágenes desde el editor de juegos (máximo 3 MB). Puedes borrar las que ya no estén vinculadas a una ficha. Se muestran las 100 más recientes.</p><div class="grid">${files.map(f=>`<article class="item"><img src="${esc(safeMedia(f.url))}" alt="Imagen subida" loading="lazy"><div class="item-body"><span class="small">${esc(f.name)} · ${Math.ceil(f.size/1024)} KB</span><button class="btn secondary small" data-remove-media="${esc(f.name)}">Borrar si no está en uso</button></div></article>`).join('')||'<p>No has subido imágenes al bucket todavía. Las imágenes iniciales se sirven desde Netlify.</p>'}</div><p id="mediaMsg"></p>`;
 body.querySelectorAll('[data-remove-media]').forEach(btn=>btn.onclick=async()=>{if(!confirm('¿Borrar esta imagen de Supabase?'))return;try{await api('/api/admin/media/'+encodeURIComponent(btn.dataset.removeMedia),{method:'DELETE'});await adminMedia(body);}catch(e){$('#mediaMsg').textContent=e.message;}});
}
async function adminJobs(body){
 const jobs=await api('/api/admin/jobs');
 const names={queued:'En cola',running:'En curso',done:'Terminada',failed:'Fallida'};
 body.innerHTML=`<h2>Tareas de Netlify</h2><p>Los botones encolan trabajo; no significan que haya terminado. Actualiza para comprobar el resultado.</p><p><button class="btn secondary small" id="reloadJobs">Actualizar estado</button></p><table class="data"><tr><th>Tarea</th><th>Estado</th><th>Resultado / error</th><th>Fecha</th></tr>${jobs.map(j=>`<tr><td>${j.kind==='links'?'Enlaces':'Automatización'}</td><td>${esc(names[j.status]||j.status)}</td><td>${esc(j.error||j.result?.note||'Pendiente')}${j.result?.title?`<br>${esc(j.result.title)}`:''}${j.result?.results?`<br>${j.result.results.length} enlaces comprobados`:''}</td><td>${fmtDate(j.created_at)}</td></tr>`).join('')||'<tr><td colspan="4">No hay tareas todavía.</td></tr>'}</table>`;
 $('#reloadJobs').onclick=()=>adminJobs(body);
}
async function adminAudit(body) {
  const logs = await api('/api/admin/audit').catch(()=>[]);
  body.innerHTML = `<h2>Historial de acciones</h2><table class="data"><tr><th>Acción</th><th>Detalle</th><th>Fecha</th></tr>
  ${logs.map(l=>`<tr><td>${esc(l.action)}</td><td>${esc(l.detail)}</td><td>${fmtDate(l.created_at)}</td></tr>`).join('')||'<tr><td colspan="3">Sin registros.</td></tr>'}</table>`;
}

async function articlePage(){
 app.innerHTML=`<p class="crumbs"><a href="/" data-route>Archivo</a> / Notas</p><article class="prose"><span class="badge">GUÍA / 01</span><h1>Emulación responsable: antes de instalar</h1><p class="lede">Un emulador, un juego y sus recursos no son lo mismo. Vale la pena distinguirlos antes de descargar nada.</p><h2>El emulador no incluye los juegos</h2><p>Un emulador reproduce el comportamiento de otra máquina. Su licencia no concede derechos sobre juegos ni sobre la BIOS de una consola. Consulta la normativa de tu país y las condiciones del titular.</p><h2>Busca la distribución del autor</h2><p>Un proyecto libre puede ofrecer su propio código y recursos. En otros casos, un motor abierto necesita archivos comerciales que debes obtener por una vía autorizada. Que un juego sea antiguo no lo convierte en dominio público.</p>${adSlot('article','Guía')}<h2>Una comprobación HTTP tiene límites</h2><p>Que una página responda no demuestra que un archivo sea seguro ni que una distribución esté autorizada. Por eso mantenemos separadas la verificación técnica del enlace y la revisión editorial de su fuente.</p><h2>Antes de ejecutar</h2><p>Descarga desde el proyecto, revisa requisitos y licencia y verifica firmas o sumas de comprobación cuando estén disponibles. Nunca desactives las protecciones del sistema solo porque lo diga un instalador.</p><p><a href="/solicitudes" data-route>Sugerir una fuente legítima ↗</a></p></article>`;
}
window.startPixelArchivo=()=>init().catch(e=>{app.innerHTML='<h1>No se pudo cargar el archivo</h1><p>Inténtalo de nuevo en unos momentos.</p>';console.error(e);});

// Explicit labels for every generated form, including the private editor.
function wireLabels(){
 document.querySelectorAll('form label:not([for])').forEach((label,index)=>{
  if(label.querySelector('input,select,textarea'))return;
  const control=label.nextElementSibling;
  if(control && control.matches('input,select,textarea')){
   if(!control.id)control.id=(control.form?.id||'form')+'-'+(control.name||index);
   label.htmlFor=control.id;
  }
 });
}
new MutationObserver(wireLabels).observe(document.body,{childList:true,subtree:true});wireLabels();
