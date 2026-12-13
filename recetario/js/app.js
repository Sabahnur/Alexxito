import {
  db, settings, newId, localDb, cloudEnabled, initStore, currentUser, onRemoteChange, onAuthChange,
  onSyncError, signIn, signUp, resetPassword, logOut, authMessage,
} from './store.js';
import {
  parseRecipeText, scaleSegments, linesToItems, itemsToLines, emptyRecipe, youtubeId,
  recipeToText, geminiPrompt, formatNumber,
} from './parser.js';

const $app = document.getElementById('app');
const state = {
  filter: { q: '', cat: '', tag: '', fav: false, sort: 'recent' },
  draft: null,          // receta en edición sin guardar
  view: { target: null, done: new Set(), stepDone: new Set() },
  wakeLock: null,
};

// ---------------------------------------------------------------- utilidades
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const go = hash => { location.hash = hash; };

function toast(msg) {
  document.querySelectorAll('.toast').forEach(x => x.remove());
  const t = document.createElement('div');
  t.className = 'toast';
  t.textContent = msg;
  document.body.appendChild(t);
  setTimeout(() => t.classList.add('show'), 10);
  setTimeout(() => { t.classList.remove('show'); setTimeout(() => t.remove(), 300); }, 2600);
}

async function copy(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch {
    const ta = document.createElement('textarea');
    ta.value = text; document.body.appendChild(ta); ta.select();
    const ok = document.execCommand('copy'); ta.remove(); return ok;
  }
}

function imageFor(r) {
  if (r.image) return r.image;
  const yt = youtubeId(r.source);
  return yt ? `https://i.ytimg.com/vi/${yt}/hqdefault.jpg` : '';
}

function matchCategory(name) {
  const cats = settings.categories;
  const found = cats.find(c => norm(c) === norm(name));
  if (found) return found;
  settings.categories = [...cats, name];
  return name;
}

function header(title, { back = null, actions = '' } = {}) {
  return `<header class="bar">
    ${back ? `<a class="icon-btn" href="${back}" aria-label="Volver">‹</a>` : '<span class="brand-dot"></span>'}
    <h1>${esc(title)}</h1>
    <div class="bar-actions">${actions}</div>
  </header>`;
}

// ---------------------------------------------------------------- lista
const TRASH_DAYS = 30;
const live = list => list.filter(r => !r.deletedAt);

async function renderList() {
  const all = live(await db.all());
  const f = state.filter;
  const cats = settings.categories;
  const tagCount = {};
  all.forEach(r => (r.tags || []).forEach(t => { tagCount[t] = (tagCount[t] || 0) + 1; }));
  const tags = Object.keys(tagCount).sort((a, b) => tagCount[b] - tagCount[a] || a.localeCompare(b));

  const q = norm(f.q);
  let list = all.filter(r =>
    (!f.cat || (r.categories || []).includes(f.cat)) &&
    (!f.tag || (r.tags || []).includes(f.tag)) &&
    (!f.fav || r.favorite) &&
    (!q || norm([r.title, r.description, ...(r.tags || []), ...(r.categories || []),
      ...(r.ingredients || []).map(i => i.text)].join(' ')).includes(q)));
  list.sort(f.sort === 'az' ? (a, b) => a.title.localeCompare(b.title, 'es') : (a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));

  const catChip = (val, label, n) =>
    `<button class="chip ${f.cat === val && !f.fav ? 'on' : ''}" data-cat="${esc(val)}">${esc(label)}${n !== undefined ? ` <small>${n}</small>` : ''}</button>`;

  $app.innerHTML = `
    ${header('Recetario', { actions: `<a class="icon-btn" href="#/ajustes" aria-label="Ajustes">⚙︎</a>` })}
    <main class="list">
      <div class="search">
        <input id="q" type="search" placeholder="Buscar receta o ingrediente…" value="${esc(f.q)}" autocomplete="off">
        <select id="sort" aria-label="Orden">
          <option value="recent" ${f.sort === 'recent' ? 'selected' : ''}>Recientes</option>
          <option value="az" ${f.sort === 'az' ? 'selected' : ''}>A–Z</option>
        </select>
      </div>
      <div class="chips scroll">
        ${catChip('', 'Todas', all.length)}
        <button class="chip ${f.fav ? 'on' : ''}" data-fav="1">★ Favoritas</button>
        ${cats.map(c => catChip(c, c, all.filter(r => (r.categories || []).includes(c)).length)).join('')}
      </div>
      ${tags.length ? `<div class="chips scroll tags">${tags.map(t =>
        `<button class="chip tag ${f.tag === t ? 'on' : ''}" data-tag="${esc(t)}">#${esc(t)}</button>`).join('')}</div>` : ''}
      ${list.length ? `<div class="grid">${list.map(card).join('')}</div>` : emptyState(all.length)}
    </main>
    <a class="fab" href="#/importar" aria-label="Añadir receta">＋</a>`;

  const qEl = document.getElementById('q');
  qEl.addEventListener('input', () => {
    f.q = qEl.value;
    clearTimeout(renderList.t);
    renderList.t = setTimeout(async () => {
      const pos = qEl.selectionStart;
      await renderList();
      const n = document.getElementById('q'); n.focus(); n.setSelectionRange(pos, pos);
    }, 200);
  });
  document.getElementById('sort').onchange = e => { f.sort = e.target.value; renderList(); };
  $app.querySelectorAll('[data-cat]').forEach(b => b.onclick = () => { f.cat = f.cat === b.dataset.cat ? '' : b.dataset.cat; f.fav = false; renderList(); });
  $app.querySelectorAll('[data-fav]').forEach(b => b.onclick = () => { f.fav = !f.fav; f.cat = ''; renderList(); });
  $app.querySelectorAll('[data-tag]').forEach(b => b.onclick = () => { f.tag = f.tag === b.dataset.tag ? '' : b.dataset.tag; renderList(); });
}

function card(r) {
  const img = imageFor(r);
  const meta = [r.totalTime || r.cookTime || r.prepTime, r.servings ? `${r.servings} rac.` : ''].filter(Boolean).join(' · ');
  return `<a class="card" href="#/r/${r.id}">
    <div class="thumb">${img ? `<img src="${esc(img)}" alt="" loading="lazy">` : `<span>${esc((r.title || '?').trim()[0] || '?')}</span>`}
      ${r.favorite ? '<i class="star">★</i>' : ''}</div>
    <div class="card-body">
      <strong>${esc(r.title || 'Sin título')}</strong>
      ${meta ? `<small>${esc(meta)}</small>` : ''}
      ${(r.categories || []).length ? `<small class="cats">${esc(r.categories.join(' · '))}</small>` : ''}
    </div>
  </a>`;
}

function emptyState(total) {
  if (total) return '<p class="empty">No hay recetas con estos filtros.</p>';
  return `<div class="empty">
    <p><strong>Aún no tienes recetas.</strong></p>
    <p>Pulsa <b>＋</b> para pegar una receta de Gemini, de una descripción de YouTube o de un texto de Instagram.</p>
    <p>También puedes usar el botón <b>Compartir</b> de otras apps y elegir <b>Recetario</b> (con la app instalada).</p>
  </div>`;
}

// ---------------------------------------------------------------- importar
function renderImport(prefill = {}) {
  const link = prefill.url || '';
  $app.innerHTML = `
    ${header('Añadir receta', { back: '#/' })}
    <main class="form">
      <section class="panel">
        <h2>1 · Pega el texto de la receta</h2>
        <p class="hint">Respuesta de Gemini, descripción de un vídeo de YouTube, texto de una publicación de Instagram, una web…</p>
        <textarea id="txt" rows="12" placeholder="Pega aquí la receta">${esc(prefill.text || '')}</textarea>
        <div class="row">
          <button class="btn ghost" id="paste">Pegar</button>
          <button class="btn primary" id="parse">Analizar receta</button>
        </div>
      </section>

      <section class="panel">
        <h2>¿Solo tienes un enlace de YouTube o Instagram?</h2>
        <p class="hint">La app no puede abrir esos enlaces por sí sola. Te copia una instrucción para Gemini con el enlace: pégala en Gemini y, cuando responda, copia su respuesta y pégala arriba (o compártela con Recetario).</p>
        <input id="link" type="url" placeholder="https://www.youtube.com/watch?v=…" value="${esc(link)}">
        <div class="row">
          <button class="btn primary" id="gem">Copiar instrucción y abrir Gemini</button>
        </div>
        <p class="hint small">Gemini suele poder ver vídeos de YouTube. Con Instagram a menudo no puede acceder: en ese caso copia el texto de la publicación y pégalo arriba.</p>
      </section>

      <section class="panel">
        <h2>¿Vas a pedir a Gemini una receta nueva?</h2>
        <p class="hint">Copia esta instrucción y añade lo que quieras (por ejemplo, “una lasaña de verduras para 6”). Gemini responderá en el formato que mejor reconoce la app.</p>
        <div class="row">
          <button class="btn ghost" id="gemfmt">Copiar instrucción de formato</button>
          <a class="btn ghost" href="#/nueva" id="manual">Escribirla a mano</a>
        </div>
      </section>
    </main>`;

  const txt = document.getElementById('txt');
  const linkEl = document.getElementById('link');
  document.getElementById('paste').onclick = async () => {
    try { txt.value = await navigator.clipboard.readText(); } catch { toast('No se pudo leer el portapapeles. Mantén pulsado el cuadro y elige Pegar.'); }
  };
  document.getElementById('parse').onclick = () => {
    if (!txt.value.trim()) { toast('Pega primero el texto de la receta'); return; }
    const r = parseRecipeText(txt.value);
    if (!r.source && linkEl.value.trim()) r.source = linkEl.value.trim();
    if (!r.title && prefill.title) r.title = prefill.title;
    r.categories = r.categories.map(matchCategory);
    state.draft = r;
    go('#/nueva');
  };
  document.getElementById('gem').onclick = async () => {
    const url = linkEl.value.trim();
    if (!/^https?:\/\//.test(url)) { toast('Pega un enlace válido'); return; }
    await copy(geminiPrompt(url));
    toast('Instrucción copiada. Pégala en Gemini.');
    window.open('https://gemini.google.com/app', '_blank', 'noopener');
  };
  document.getElementById('manual').onclick = () => { state.draft = null; };
  document.getElementById('gemfmt').onclick = async () => {
    await copy(geminiPrompt());
    toast('Instrucción copiada');
  };
}

// ---------------------------------------------------------------- ver receta
async function renderRecipe(id, cached = null) {
  // con la receta en memoria se redibuja sin esperas (evita perder toques rápidos)
  const r = cached ?? await db.get(id);
  if (!r || r.deletedAt) { go('#/'); return; }
  if (state.view.target?.id !== id) state.view = { target: { id, n: r.servings || 1 }, done: new Set(), stepDone: new Set() };
  const v = state.view;
  const base = r.servings || null;
  const factor = base ? v.target.n / base : v.target.n;
  const img = imageFor(r);
  const meta = [['Preparación', r.prepTime], ['Cocción', r.cookTime], ['Reposo', r.restTime], ['Total', r.totalTime], ['Dificultad', r.difficulty]]
    .filter(([, x]) => x);

  let stepN = 0;
  $app.innerHTML = `
    ${header('', {
      back: '#/', actions: `
      <button class="icon-btn" id="fav" aria-label="Favorita">${r.favorite ? '★' : '☆'}</button>
      <button class="icon-btn" id="share" aria-label="Compartir">⤴</button>
      <a class="icon-btn" href="#/editar/${r.id}" aria-label="Editar">✎</a>`,
    })}
    <main class="recipe">
      ${img ? `<div class="hero"><img src="${esc(img)}" alt=""></div>` : ''}
      <h1 class="title">${esc(r.title || 'Sin título')}</h1>
      ${(r.categories || []).length || (r.tags || []).length ? `<div class="chips">
        ${(r.categories || []).map(c => `<span class="chip on small">${esc(c)}</span>`).join('')}
        ${(r.tags || []).map(t => `<span class="chip tag small">#${esc(t)}</span>`).join('')}</div>` : ''}
      ${meta.length ? `<dl class="meta">${meta.map(([k, x]) => `<div><dt>${k}</dt><dd>${esc(x)}</dd></div>`).join('')}</dl>` : ''}
      ${r.description ? `<p class="desc">${esc(r.description).replace(/\n/g, '<br>')}</p>` : ''}

      <section class="block">
        <div class="block-head">
          <h2>Ingredientes</h2>
          <div class="stepper">
            <span>${base ? 'Comensales' : 'Cantidad'}</span>
            <button id="minus" aria-label="Menos">−</button>
            <output>${base ? v.target.n : '×' + formatNumber(v.target.n)}</output>
            <button id="plus" aria-label="Más">＋</button>
          </div>
        </div>
        ${base && v.target.n !== base ? `<p class="hint">Receta original para ${base}. Cantidades ajustadas ×${formatNumber(factor)}. <button class="link" id="reset">Restablecer</button></p>`
          : !base ? '<p class="hint">Esta receta no indica raciones: el selector multiplica las cantidades. Puedes indicarlas al editarla.</p>' : ''}
        <ul class="ings">
          ${(r.ingredients || []).map((it, i) => it.type === 'group'
            ? `<li class="group">${esc(it.text)}</li>`
            : `<li class="${v.done.has(i) ? 'done' : ''}" data-i="${i}"><span class="box"></span><span>${renderScaled(it.text, factor)}</span></li>`).join('')}
        </ul>
      </section>

      <section class="block">
        <h2>Preparación</h2>
        <ol class="steps">
          ${(r.steps || []).map((it, i) => it.type === 'group'
            ? `<li class="group">${esc(it.text)}</li>`
            : `<li class="${v.stepDone.has(i) ? 'done' : ''}" data-s="${i}"><b>${++stepN}</b><span>${esc(it.text)}</span></li>`).join('')}
        </ol>
        ${factor !== 1 ? '<p class="hint small">Las cantidades que aparecen dentro de los pasos no se ajustan.</p>' : ''}
      </section>

      ${r.notes ? `<section class="block"><h2>Notas</h2><p>${esc(r.notes).replace(/\n/g, '<br>')}</p></section>` : ''}
      ${r.source ? `<p class="source">Fuente: <a href="${esc(r.source)}" target="_blank" rel="noopener">${esc(r.source)}</a></p>` : ''}

      <div class="row end">
        ${'wakeLock' in navigator ? `<button class="btn ghost" id="wake">${state.wakeLock ? 'Pantalla: siempre encendida' : 'Mantener pantalla encendida'}</button>` : ''}
        <button class="btn danger" id="del">Eliminar</button>
      </div>
    </main>`;

  const step = base ? 1 : 0.5;
  document.getElementById('minus').onclick = () => { if (v.target.n - step >= (base ? 1 : 0.5)) { v.target.n -= step; renderRecipe(id, r); } };
  document.getElementById('plus').onclick = () => { v.target.n += step; renderRecipe(id, r); };
  const reset = document.getElementById('reset');
  if (reset) reset.onclick = () => { v.target.n = base; renderRecipe(id, r); };
  $app.querySelectorAll('[data-i]').forEach(li => li.onclick = () => {
    const i = +li.dataset.i; v.done.has(i) ? v.done.delete(i) : v.done.add(i); li.classList.toggle('done');
  });
  $app.querySelectorAll('[data-s]').forEach(li => li.onclick = () => {
    const i = +li.dataset.s; v.stepDone.has(i) ? v.stepDone.delete(i) : v.stepDone.add(i); li.classList.toggle('done');
  });
  document.getElementById('fav').onclick = async () => { r.favorite = !r.favorite; await db.put(r); renderRecipe(id, r); };
  document.getElementById('share').onclick = async () => {
    const text = recipeToText(r);
    if (navigator.share) { try { await navigator.share({ title: r.title, text }); } catch { /* cancelado */ } } else if (await copy(text)) toast('Receta copiada como texto');
  };
  document.getElementById('del').onclick = async () => {
    if (!confirm(`¿Mover “${r.title}” a la papelera? Podrás recuperarla durante ${TRASH_DAYS} días desde Ajustes.`)) return;
    await db.put({ ...r, deletedAt: Date.now(), updatedAt: Date.now() });
    toast('Receta movida a la papelera'); go('#/');
  };
  const wake = document.getElementById('wake');
  if (wake) wake.onclick = async () => {
    try {
      if (state.wakeLock) { await state.wakeLock.release(); state.wakeLock = null; } else {
        state.wakeLock = await navigator.wakeLock.request('screen');
        state.wakeLock.addEventListener('release', () => { state.wakeLock = null; });
      }
    } catch { toast('El navegador no ha permitido mantener la pantalla encendida'); }
    renderRecipe(id, r);
  };
}

function renderScaled(text, factor) {
  return scaleSegments(text, factor).map(s => (s.qty ? `<b>${esc(s.text)}</b>` : esc(s.text))).join('');
}

// ---------------------------------------------------------------- editar
async function renderEdit(id) {
  let r;
  if (id) {
    r = await db.get(id);
    if (!r) { go('#/'); return; }
  } else {
    r = state.draft || emptyRecipe();
  }
  const cats = settings.categories;
  const selected = new Set(r.categories || []);
  for (const c of selected) if (!cats.includes(c)) cats.push(c);
  const isNew = !id;

  $app.innerHTML = `
    ${header(isNew ? 'Revisar y guardar' : 'Editar receta', { back: isNew ? '#/importar' : `#/r/${id}` })}
    <main class="form">
      ${isNew && state.draft ? '<p class="hint panel note">Revisa lo que se ha detectado y corrige lo necesario antes de guardar.</p>' : ''}
      <label>Título<input id="title" value="${esc(r.title)}" required></label>
      <div class="cols">
        <label>Raciones<input id="servings" type="number" min="1" inputmode="numeric" value="${r.servings ?? ''}" placeholder="p. ej. 4"></label>
        <label>Dificultad<input id="difficulty" value="${esc(r.difficulty)}"></label>
      </div>
      <div class="cols">
        <label>Preparación<input id="prepTime" value="${esc(r.prepTime)}" placeholder="15 min"></label>
        <label>Cocción<input id="cookTime" value="${esc(r.cookTime)}" placeholder="30 min"></label>
      </div>
      <div class="cols">
        <label>Reposo<input id="restTime" value="${esc(r.restTime)}"></label>
        <label>Total<input id="totalTime" value="${esc(r.totalTime)}"></label>
      </div>

      <fieldset>
        <legend>Categorías</legend>
        <div class="chips wrap" id="cats">
          ${cats.map(c => `<button type="button" class="chip ${selected.has(c) ? 'on' : ''}" data-c="${esc(c)}">${esc(c)}</button>`).join('')}
        </div>
        <div class="row tight"><input id="newcat" placeholder="Nueva categoría"><button type="button" class="btn ghost" id="addcat">Añadir</button></div>
      </fieldset>

      <label>Etiquetas <span class="hint">(separadas por comas)</span>
        <input id="tags" value="${esc((r.tags || []).join(', '))}" placeholder="rápida, vegetariana, horno">
      </label>

      <label>Ingredientes <span class="hint">(uno por línea; para un subgrupo escribe “## Para la salsa”)</span>
        <textarea id="ings" rows="10">${esc(itemsToLines(r.ingredients))}</textarea>
      </label>
      <label>Pasos <span class="hint">(uno por línea, sin numerar; subgrupos con “## ”)</span>
        <textarea id="steps" rows="10">${esc(itemsToLines(r.steps))}</textarea>
      </label>
      <label>Descripción<textarea id="description" rows="3">${esc(r.description)}</textarea></label>
      <label>Notas<textarea id="notes" rows="3">${esc(r.notes)}</textarea></label>
      <label>Enlace de origen<input id="source" type="url" value="${esc(r.source)}" placeholder="https://…"></label>

      <fieldset>
        <legend>Foto</legend>
        <div class="photo">
          <img id="preview" src="${esc(imageFor(r))}" alt="" ${imageFor(r) ? '' : 'hidden'}>
          <div class="row tight">
            <label class="btn ghost file">Elegir foto<input id="photo" type="file" accept="image/*" hidden></label>
            <button type="button" class="btn ghost" id="nophoto" ${r.image ? '' : 'hidden'}>Quitar foto</button>
          </div>
          <p class="hint small">Si el enlace de origen es de YouTube y no eliges foto, se usa la miniatura del vídeo.</p>
        </div>
      </fieldset>

      <div class="row end sticky">
        <a class="btn ghost" href="${isNew ? '#/importar' : `#/r/${id}`}">Cancelar</a>
        <button class="btn primary" id="save">Guardar</button>
      </div>
    </main>`;

  let image = r.image || '';
  const catsEl = document.getElementById('cats');
  catsEl.onclick = e => {
    const b = e.target.closest('[data-c]'); if (!b) return;
    const c = b.dataset.c; selected.has(c) ? selected.delete(c) : selected.add(c); b.classList.toggle('on');
  };
  document.getElementById('addcat').onclick = () => {
    const inp = document.getElementById('newcat'); const name = inp.value.trim(); if (!name) return;
    const c = matchCategory(name); selected.add(c);
    if (!catsEl.querySelector(`[data-c="${CSS.escape(c)}"]`)) catsEl.insertAdjacentHTML('beforeend', `<button type="button" class="chip on" data-c="${esc(c)}">${esc(c)}</button>`);
    else catsEl.querySelector(`[data-c="${CSS.escape(c)}"]`).classList.add('on');
    inp.value = '';
  };
  document.getElementById('photo').onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    try {
      image = await resizeImage(f, 900);
      const p = document.getElementById('preview'); p.src = image; p.hidden = false;
      document.getElementById('nophoto').hidden = false;
    } catch { toast('No se pudo cargar la imagen'); }
  };
  document.getElementById('nophoto').onclick = () => {
    image = ''; document.getElementById('nophoto').hidden = true;
    const p = document.getElementById('preview'); const yt = youtubeId(document.getElementById('source').value);
    if (yt) p.src = `https://i.ytimg.com/vi/${yt}/hqdefault.jpg`; else p.hidden = true;
  };
  document.getElementById('save').onclick = async () => {
    const val = k => document.getElementById(k).value.trim();
    if (!val('title')) { toast('Falta el título'); document.getElementById('title').focus(); return; }
    const s = parseInt(val('servings'), 10);
    const out = {
      ...r,
      id: r.id || newId(),
      title: val('title'),
      servings: s > 0 ? s : null,
      difficulty: val('difficulty'), prepTime: val('prepTime'), cookTime: val('cookTime'),
      restTime: val('restTime'), totalTime: val('totalTime'),
      categories: [...selected],
      tags: [...new Set(val('tags').split(',').map(t => t.trim().replace(/^#/, '').toLowerCase()).filter(Boolean))],
      ingredients: linesToItems(document.getElementById('ings').value, 'ingredients'),
      steps: linesToItems(document.getElementById('steps').value, 'steps'),
      description: val('description'), notes: val('notes'), source: val('source'), image,
      createdAt: r.createdAt || Date.now(), updatedAt: Date.now(),
    };
    await db.put(out);
    state.draft = null;
    state.view = { target: null, done: new Set(), stepDone: new Set() };
    toast('Receta guardada');
    go(`#/r/${out.id}`);
  };
}

function resizeImage(file, max) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      resolve(c.toDataURL('image/jpeg', 0.78));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('imagen')); };
    img.src = url;
  });
}

// ---------------------------------------------------------------- ajustes
async function renderSettings() {
  const everything = await db.all();
  const all = live(everything);
  const trash = everything.filter(r => r.deletedAt).sort((a, b) => b.deletedAt - a.deletedAt);
  const user = currentUser();
  const cats = settings.categories;
  let persisted = null;
  try { persisted = await navigator.storage?.persisted?.(); } catch { /* sin soporte */ }

  $app.innerHTML = `
    ${header('Ajustes', { back: '#/' })}
    <main class="form">
      <section class="panel">
        <h2>Cuenta</h2>
        ${cloudEnabled && user ? `<p>Conectado como <strong>${esc(user.email)}</strong>.</p>
          <p class="hint">Tus recetas se guardan en tu cuenta y se sincronizan entre dispositivos. Sin conexión puedes seguir usando la app: los cambios se suben al recuperarla.</p>
          <p class="hint small" id="netstate">${navigator.onLine ? 'Estado: con conexión.' : 'Estado: sin conexión. Los cambios se subirán al reconectar.'}</p>
          <button class="btn ghost" id="logout">Cerrar sesión</button>`
        : '<p class="hint">Modo local: las recetas solo se guardan en este dispositivo. Para tener cuenta con email y guardarlas en la nube hay que configurar Firebase (ver CONFIGURAR-FIREBASE.md).</p>'}
      </section>

      <section class="panel">
        <h2>Categorías</h2>
        <ul class="catlist">
          ${cats.map((c, i) => `<li><span>${esc(c)} <small>${all.filter(r => (r.categories || []).includes(c)).length}</small></span>
            <span><button class="icon-btn" data-up="${i}" aria-label="Subir">↑</button><button class="icon-btn" data-rn="${i}" aria-label="Renombrar">✎</button><button class="icon-btn" data-del="${i}" aria-label="Eliminar">✕</button></span></li>`).join('')}
        </ul>
        <div class="row tight"><input id="newcat" placeholder="Nueva categoría"><button class="btn ghost" id="addcat">Añadir</button></div>
      </section>

      <section class="panel">
        <h2>Copia de seguridad</h2>
        ${cloudEnabled
          ? `<p class="hint">Tienes ${all.length} recetas en tu cuenta. Como copia adicional, independiente de la nube, puedes exportarlas a un archivo y guardarlo, por ejemplo, en Google Drive.</p>`
          : `<p class="hint">Tus ${all.length} recetas se guardan solo en este dispositivo y en este navegador. Si borras los datos del navegador o desinstalas la app, se pierden. Exporta una copia de vez en cuando y guárdala, por ejemplo, en Google Drive.</p>
        ${persisted === false ? '<p class="hint small">El navegador aún no garantiza conservar los datos. Instalar la app en la pantalla de inicio lo suele activar.</p>' : ''}`}
        <div class="row">
          <button class="btn primary" id="export">Exportar copia</button>
          <label class="btn ghost file">Importar copia<input id="import" type="file" accept="application/json,.json" hidden></label>
        </div>
      </section>

      <section class="panel">
        <h2>Papelera</h2>
        ${trash.length ? `<p class="hint">Las recetas se borran definitivamente ${TRASH_DAYS} días después de enviarlas aquí.</p>
        <ul class="catlist">${trash.map(r => `<li><span>${esc(r.title || 'Sin título')} <small>${daysLeft(r)} d</small></span>
          <span><button class="btn ghost small" data-restore="${esc(r.id)}">Recuperar</button>
          <button class="icon-btn" data-purge="${esc(r.id)}" aria-label="Borrar definitivamente">✕</button></span></li>`).join('')}</ul>`
        : '<p class="hint">Vacía.</p>'}
      </section>

      <section class="panel">
        <h2>Instrucción para Gemini</h2>
        <p class="hint">Es el formato que mejor reconoce la app.</p>
        <pre class="prompt">${esc(geminiPrompt())}</pre>
        <button class="btn ghost" id="copyprompt">Copiar</button>
      </section>
    </main>`;

  const save = list => { settings.categories = list; renderSettings(); };
  $app.querySelectorAll('[data-up]').forEach(b => b.onclick = () => {
    const i = +b.dataset.up; if (!i) return; const l = [...cats]; [l[i - 1], l[i]] = [l[i], l[i - 1]]; save(l);
  });
  $app.querySelectorAll('[data-rn]').forEach(b => b.onclick = async () => {
    const i = +b.dataset.rn; const old = cats[i];
    const name = prompt('Nuevo nombre', old)?.trim(); if (!name || name === old) return;
    const l = [...cats]; l[i] = name;
    const changed = all.filter(r => (r.categories || []).includes(old)).map(r => ({ ...r, categories: r.categories.map(c => (c === old ? name : c)) }));
    await db.putMany(changed); save([...new Set(l)]);
  });
  $app.querySelectorAll('[data-del]').forEach(b => b.onclick = async () => {
    const i = +b.dataset.del; const c = cats[i];
    const used = all.filter(r => (r.categories || []).includes(c));
    if (!confirm(`¿Eliminar la categoría “${c}”?${used.length ? ` Se quitará de ${used.length} receta(s); las recetas no se borran.` : ''}`)) return;
    await db.putMany(used.map(r => ({ ...r, categories: r.categories.filter(x => x !== c) })));
    save(cats.filter((_, j) => j !== i));
  });
  document.getElementById('addcat').onclick = () => {
    const n = document.getElementById('newcat').value.trim(); if (!n) return;
    if (cats.some(c => norm(c) === norm(n))) { toast('Esa categoría ya existe'); return; }
    save([...cats, n]);
  };
  document.getElementById('export').onclick = () => {
    const data = { app: 'recetario', version: 1, exportedAt: new Date().toISOString(), categories: cats, recipes: everything };
    const blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `recetario-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  document.getElementById('import').onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    try {
      const data = JSON.parse(await f.text());
      if (!Array.isArray(data.recipes)) throw new Error('formato');
      const valid = data.recipes.filter(r => r && r.id && typeof r.title === 'string');
      const existing = new Set(everything.map(r => r.id));
      const dup = valid.filter(r => existing.has(r.id)).length;
      if (!confirm(`Se importarán ${valid.length} receta(s).${dup ? ` ${dup} ya existen y se sustituirán por la versión de la copia.` : ''} ¿Continuar?`)) return;
      await db.putMany(valid);
      if (Array.isArray(data.categories)) settings.categories = [...new Set([...cats, ...data.categories])];
      toast(`${valid.length} receta(s) importadas`);
      renderSettings();
    } catch { toast('El archivo no es una copia válida de Recetario'); }
  };
  document.getElementById('copyprompt').onclick = async () => { await copy(geminiPrompt()); toast('Instrucción copiada'); };
  $app.querySelectorAll('[data-restore]').forEach(b => b.onclick = async () => {
    const r = trash.find(x => x.id === b.dataset.restore);
    const { deletedAt, ...rest } = r;
    await db.put({ ...rest, updatedAt: Date.now() });
    toast('Receta recuperada'); renderSettings();
  });
  $app.querySelectorAll('[data-purge]').forEach(b => b.onclick = async () => {
    const r = trash.find(x => x.id === b.dataset.purge);
    if (!confirm(`¿Borrar “${r.title}” definitivamente? No se puede deshacer.`)) return;
    await db.remove(r.id); renderSettings();
  });
  const lo = document.getElementById('logout');
  if (lo) lo.onclick = async () => {
    if (!confirm('¿Cerrar sesión en este dispositivo? Tus recetas siguen guardadas en tu cuenta.')) return;
    await logOut();
  };
}

function daysLeft(r) {
  return Math.max(0, TRASH_DAYS - Math.floor((Date.now() - r.deletedAt) / 86400000));
}

async function purgeTrash() {
  const old = (await db.all()).filter(r => r.deletedAt && daysLeft(r) === 0);
  for (const r of old) await db.remove(r.id);
}

// ---------------------------------------------------------------- acceso
function renderLogin(mode = 'login') {
  const signup = mode === 'signup';
  $app.innerHTML = `
    <main class="form auth">
      <div class="auth-head">
        <img src="icons/icon.svg" alt="" width="72" height="72">
        <h1>Recetario</h1>
        <p class="hint">${signup ? 'Crea tu cuenta para guardar tus recetas en la nube.' : 'Entra para ver tus recetas.'}</p>
      </div>
      <form class="panel" id="authform" novalidate>
        <label>Email<input id="email" type="email" autocomplete="email" inputmode="email" required></label>
        <label>Contraseña<input id="pass" type="password" autocomplete="${signup ? 'new-password' : 'current-password'}" minlength="6" required></label>
        ${signup ? '<label>Repite la contraseña<input id="pass2" type="password" autocomplete="new-password" required></label>' : ''}
        <p class="error" id="err" role="alert"></p>
        <button class="btn primary wide" id="submit">${signup ? 'Crear cuenta' : 'Entrar'}</button>
        ${signup ? '' : '<button type="button" class="link" id="forgot">He olvidado mi contraseña</button>'}
      </form>
      <p class="center">${signup ? '¿Ya tienes cuenta?' : '¿Primera vez?'} <button class="link" id="switch">${signup ? 'Entrar' : 'Crear cuenta'}</button></p>
    </main>`;
  const err = document.getElementById('err');
  const email = () => document.getElementById('email').value.trim();
  document.getElementById('switch').onclick = () => renderLogin(signup ? 'login' : 'signup');
  document.getElementById('authform').onsubmit = async e => {
    e.preventDefault();
    err.textContent = '';
    const pass = document.getElementById('pass').value;
    if (signup && pass !== document.getElementById('pass2').value) { err.textContent = 'Las contraseñas no coinciden.'; return; }
    const btn = document.getElementById('submit');
    btn.disabled = true; btn.textContent = 'Un momento…';
    try {
      if (signup) await signUp(email(), pass); else await signIn(email(), pass);
    } catch (ex) {
      err.textContent = authMessage(ex);
      btn.disabled = false; btn.textContent = signup ? 'Crear cuenta' : 'Entrar';
    }
  };
  const forgot = document.getElementById('forgot');
  if (forgot) forgot.onclick = async () => {
    err.textContent = '';
    if (!email()) { err.textContent = 'Escribe tu email y vuelve a pulsar.'; return; }
    try {
      await resetPassword(email());
      toast('Si el email tiene cuenta, recibirás un enlace para cambiar la contraseña');
    } catch (ex) { err.textContent = authMessage(ex); }
  };
}

// Recetas guardadas en modo local antes de tener cuenta: se ofrecen para subirlas.
async function offerMigration() {
  const user = currentUser();
  const flag = `recetario.migrated.${user.uid}`;
  if (localStorage.getItem(flag)) return;
  let local = [];
  try { local = await localDb.all(); } catch { /* sin datos locales */ }
  if (!local.length) { localStorage.setItem(flag, '1'); return; }
  if (confirm(`Hay ${local.length} receta(s) guardadas solo en este dispositivo. ¿Subirlas a tu cuenta?`)) {
    const existing = new Set((await db.all()).map(r => r.id));
    await db.putMany(local.filter(r => !existing.has(r.id)));
    const cats = settings.categories;
    let localCats = [];
    try { localCats = JSON.parse(localStorage.getItem('recetario.categories')) || []; } catch { /* nada */ }
    settings.categories = [...new Set([...cats, ...localCats, ...local.flatMap(r => r.categories || [])])];
    toast(`${local.length} receta(s) subidas a tu cuenta`);
  }
  localStorage.setItem(flag, '1');
}

// ---------------------------------------------------------------- compartir desde otras apps
function handleShare() {
  const p = new URLSearchParams(location.search);
  if (!p.has('share')) return false;
  const title = p.get('title') || '';
  const text = p.get('text') || '';
  let url = p.get('url') || '';
  const inText = text.match(/https?:\/\/\S+/);
  if (!url && inText) url = inText[0];
  const body = text.replace(url, '').trim();
  const looksLikeRecipe = body.split('\n').filter(l => l.trim()).length >= 4;
  if (looksLikeRecipe) {
    const r = parseRecipeText(body);
    if (!r.title) r.title = title;
    if (!r.source && url) r.source = url;
    r.categories = r.categories.map(matchCategory);
    state.draft = r;
    history.replaceState(null, '', location.pathname + '#/nueva');
  } else {
    state.shareFill = { url, title, text: '' };
    history.replaceState(null, '', location.pathname + '#/importar');
  }
  return true;
}

// ---------------------------------------------------------------- rutas
async function route() {
  if (cloudEnabled && !currentUser()) return renderLogin();
  const h = location.hash.replace(/^#/, '') || '/';
  const parts = h.split('/').filter(Boolean);
  window.scrollTo(0, 0);
  if (!parts.length) return renderList();
  switch (parts[0]) {
    case 'r': return renderRecipe(decodeURIComponent(parts[1]));
    case 'editar': return renderEdit(decodeURIComponent(parts[1]));
    case 'nueva': return renderEdit(null);
    case 'importar': {
      const fill = state.shareFill || {}; state.shareFill = null; return renderImport(fill);
    }
    case 'ajustes': return renderSettings();
    default: return renderList();
  }
}

window.addEventListener('hashchange', route);
document.addEventListener('visibilitychange', async () => {
  // el bloqueo de pantalla se libera al salir de la app; se recupera al volver
  if (document.visibilityState === 'visible' && state.wakeLock === null && document.getElementById('wake')?.textContent.includes('siempre')) {
    try { state.wakeLock = await navigator.wakeLock.request('screen'); } catch { /* sin permiso */ }
  }
});

async function start() {
  handleShare();
  try {
    await initStore();
  } catch (e) {
    console.error(e);
    $app.innerHTML = '<p class="loading">No se ha podido iniciar la conexión con la nube. Revisa la configuración de Firebase.</p>';
    return;
  }
  onAuthChange(async u => {
    if (u) { await offerMigration(); purgeTrash(); }
    route();
  });
  onRemoteChange(() => {
    // cambios llegados desde otro dispositivo: se refrescan la lista y la receta abierta
    const h = location.hash;
    if (!h || h === '#/' || h.startsWith('#/r/')) route();
  });
  let lastErr = 0;
  onSyncError(e => {
    if (Date.now() - lastErr < 10000) return;
    lastErr = Date.now();
    toast(e?.code === 'permission-denied' ? 'Sin permiso para guardar: revisa las reglas de Firebase' : 'Error al sincronizar con la nube');
  });
  window.addEventListener('online', () => document.getElementById('netstate')?.replaceChildren('Estado: con conexión.'));
  window.addEventListener('offline', () => document.getElementById('netstate')?.replaceChildren('Estado: sin conexión. Los cambios se subirán al reconectar.'));
  if (!cloudEnabled || currentUser()) {
    if (cloudEnabled) await offerMigration();
    purgeTrash();
  }
  route();
}

start();

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').catch(() => { /* sin conexión segura: la app funciona igual */ });
}
navigator.storage?.persist?.().catch(() => {});
