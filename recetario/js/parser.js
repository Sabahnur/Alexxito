// Analizador de recetas en texto libre (Gemini, descripciones de YouTube, pies de Instagram...)
// y escalado de cantidades. Sin dependencias.

const FRAC = {
  '½': 1 / 2, '¼': 1 / 4, '¾': 3 / 4, '⅓': 1 / 3, '⅔': 2 / 3, '⅛': 1 / 8, '⅜': 3 / 8,
  '⅝': 5 / 8, '⅞': 7 / 8, '⅕': 1 / 5, '⅖': 2 / 5, '⅗': 3 / 5, '⅘': 4 / 5, '⅙': 1 / 6, '⅚': 5 / 6,
};
const FC = Object.keys(FRAC).join('');
const NUM = `(?:\\d+\\s+\\d+\\/\\d+|\\d+\\s*[${FC}]|\\d+\\/\\d+|[${FC}]|\\d{1,3}(?:\\.\\d{3})+(?![\\d,])|\\d+(?:[.,]\\d+)?)`;
const QTY_RE = new RegExp(`(^|[^\\p{L}\\d/.,])(${NUM})(?:(\\s*[-–—]\\s*|\\s+(?:a|o|ó)\\s+)(${NUM}))?(?![\\d/])`, 'gu');

const WORD_NUM = {
  un: 1, una: 1, uno: 1, medio: 0.5, media: 0.5, dos: 2, tres: 3, cuatro: 4, cinco: 5,
  seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10, once: 11, doce: 12,
};
const WORD_RE = /^(un|una|uno|medio|media|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|once|doce)\s+(?!poco\b|poquito\b|chorrit|chorro\b|toque\b|pellizco\b|par de\b)/i;

const METRIC_RE = /^\s*(g|gr|grs|gramos?|kg|kgs|kilos?|kilogramos?|mg|ml|cl|dl|l|lt|litros?|mililitros?|cc|oz|lb|lbs)\b/i;

export function parseNumber(s) {
  s = s.trim();
  let m;
  if ((m = s.match(/^(\d+)\s+(\d+)\/(\d+)$/))) return +m[1] + m[2] / m[3];
  if ((m = s.match(new RegExp(`^(\\d+)\\s*([${FC}])$`)))) return +m[1] + FRAC[m[2]];
  if ((m = s.match(/^(\d+)\/(\d+)$/))) return m[2] === '0' ? NaN : m[1] / m[2];
  if (FRAC[s] !== undefined) return FRAC[s];
  if (/^\d{1,3}(\.\d{3})+$/.test(s)) return +s.replace(/\./g, '');
  return +s.replace(',', '.');
}

export function formatNumber(n, metric = false) {
  if (!isFinite(n)) return '';
  if (metric) {
    if (n >= 10) return String(Math.round(n));
    return String(Math.round(n * 100) / 100).replace('.', ',');
  }
  if (n >= 20) return String(Math.round(n));
  const whole = Math.floor(n);
  const frac = n - whole;
  const opts = [[0, ''], [1 / 4, '¼'], [1 / 3, '⅓'], [1 / 2, '½'], [2 / 3, '⅔'], [3 / 4, '¾'], [1, '']];
  let best = null;
  for (const [v, g] of opts) {
    const d = Math.abs(frac - v);
    if (!best || d < best.d) best = { v, g, d };
  }
  if (best.d <= 0.04) {
    const w = best.v === 1 ? whole + 1 : whole;
    if (!best.g) return String(w);
    return w ? `${w} ${best.g}` : best.g;
  }
  return String(Math.round(n * 10) / 10).replace('.', ',');
}

/**
 * Escala las cantidades de una línea de ingrediente.
 * Devuelve segmentos [{text, qty:boolean}] para poder resaltar las cantidades.
 */
export function scaleSegments(text, factor = 1) {
  const segs = [];
  let rest = text;
  let prefix = '';

  // Cantidad escrita en palabra al inicio ("una cebolla", "media cucharadita")
  const wm = rest.match(WORD_RE);
  if (wm) {
    const word = wm[1];
    const val = WORD_NUM[word.toLowerCase()];
    segs.push({ text: factor === 1 ? word : formatNumber(val * factor), qty: true });
    prefix = rest.slice(word.length);
    rest = prefix;
  }

  let last = 0;
  const out = [];
  rest.replace(QTY_RE, (m, pre, a, sep, b, offset) => {
    const start = offset + pre.length;
    const end = offset + m.length;
    const before = rest.slice(0, start).toLowerCase();
    const after = rest.slice(end);
    if (/(tipo|talla|n[º°o]\.?|número|numero|en|al|del|paso|fase)\s*$/.test(before) ||
        /^\s*(%|º|°|grados|ºc|°c)/i.test(after)) {
      return m;
    }
    out.push({ text: rest.slice(last, start), qty: false });
    const metric = METRIC_RE.test(after);
    let t;
    if (factor === 1) {
      t = rest.slice(start, end);
    } else {
      const va = parseNumber(a);
      t = formatNumber(va * factor, metric);
      if (b !== undefined) t += sep + formatNumber(parseNumber(b) * factor, metric);
    }
    out.push({ text: t, qty: true });
    last = end;
    return m;
  });
  out.push({ text: rest.slice(last), qty: false });
  return segs.concat(out).filter(s => s.text !== '');
}

export function scaleText(text, factor = 1) {
  return scaleSegments(text, factor).map(s => s.text).join('');
}

// ---------------------------------------------------------------- análisis

const SECTION_RES = [
  ['ingredients', /^(ingredientes|ingredients|lo que (vas a )?necesita(s|r)|necesitas|qu[eé] necesitas|para la receta necesitas|lista de ingredientes|compra)\b/i],
  ['steps', /^(preparaci[oó]n|instrucciones|elaboraci[oó]n|pasos|procedimiento|modo de (preparaci[oó]n|hacerlo)|forma de preparaci[oó]n|c[oó]mo (se )?(hace|prepara)|paso a paso|receta paso a paso|method|directions|instructions|steps|preparation)\b/i],
  ['notes', /^(notas?|consejos?|trucos?|tips?|sugerencias?|variaciones|variantes|conservaci[oó]n|informaci[oó]n nutricional|valores nutricionales|emplatado|presentaci[oó]n|maridaje|notes?)\b/i],
];

const CHATTER_RE = /^(¡?claro|¡?por supuesto|¡?desde luego|aqu[ií] tienes|te dejo|he aqu[ií]|¡?perfecto|¡?genial|¡?vale\b|¡?buena elecci[oó]n|esta es (una|la) receta|a continuaci[oó]n)/i;
const JUNK_RE = /^(suscr[ií]be|s[ií]gue(me|nos)|follow|dale (a )?like|comparte|activa la campan|m[aá]s recetas|link|enlace|instagram|tiktok|facebook|twitter|web|p[aá]gina web|mi canal|canal|patreon|amazon|c[oó]digo de descuento|music|m[uú]sica|guarda esta receta)\b/i;
const OUTRO_RE = /^(¿|si quieres|si te |si lo prefieres,? (puedo|te)|espero que|av[ií]same|dime si|¡?que aproveche|¡?buen provecho|¡?disfruta|¡?a disfrutar|¡?a cocinar|¿te gustar)/i;
const GENERIC_TAGS = new Set(['receta', 'recetas', 'recipe', 'recipes', 'food', 'foodie', 'foodporn', 'instafood', 'cooking', 'cocina', 'yummy', 'delicious', 'reels', 'reel', 'reelsinstagram', 'viral', 'fyp', 'foryou', 'parati', 'explore', 'homemade', 'casero', 'comida', 'recetasfaciles', 'recetafacil', 'recetassaludables', 'foodstagram', 'instagood', 'tasty', 'rico', 'delicioso']);

export function cleanInline(s) {
  return s
    .replace(/\[([^\]]+)\]\((?:[^)]+)\)/g, '$1')
    .replace(/\*\*|__/g, '')
    .replace(/(^|[\s(])\*(?=\S)([^*]+?)\*(?=[\s).,:;!?]|$)/g, '$1$2')
    .replace(/(^|[\s(])_(?=\S)([^_]+?)_(?=[\s).,:;!?]|$)/g, '$1$2')
    .replace(/`/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function stripLead(s) {
  // viñetas, casillas, emojis y símbolos iniciales
  return s
    .replace(/^\s*(?:[-*+•·–—▪►▶✓✔☐☑]|\[[ xX]?\])\s*/u, '')
    .replace(/^[^\p{L}\p{N}¿¡(½¼¾⅓⅔⅛]+/u, '')
    .trim();
}

function stripNumbering(s) {
  return s.replace(/^\s*\d\uFE0F?\u20E3\s*/u, '').replace(/^\s*(?:paso|step)?\s*\d{1,2}\s*[.)ºª:\-–]\s*/i, '').replace(/^\s*(?:paso|step)\s*\d{1,2}\s*/i, '');
}

function isNumbered(s) {
  return /^\s*\d\uFE0F?\u20E3/u.test(s) || /^\s*(?:paso\s*|step\s*)?\d{1,2}\s*[.):ºª\-–]\s+\S/i.test(s) || /^\s*(?:paso|step)\s*\d{1,2}\b/i.test(s);
}

function isBullet(s) {
  return /^\s*(?:[-*+•·–—▪►▶✓✔☐☑]|\[[ xX]?\])\s+/u.test(s) || /^\s*\p{Extended_Pictographic}/u.test(s);
}

function detectSection(bare) {
  if (bare.length > 60 || /[:：]\s*\S/.test(bare)) return null;
  for (const [name, re] of SECTION_RES) if (re.test(bare)) return name;
  return null;
}

function splitList(s) {
  return s.split(/\s*(?:,|;|\/|\by\b|\|)\s*/i).map(x => x.replace(/^#/, '').trim()).filter(Boolean);
}

function servingsFrom(s) {
  let m = s.match(/\b(?:raciones|porciones|comensales|personas|rinde|servings|serves|yield|unidades)\s*[:\-]?\s*(?:para\s*)?(?:unas?\s*)?(\d+)/i)
       || s.match(/\bpara\s+(\d+)\s*(?:[-–a]\s*\d+\s*)?(?:personas|raciones|comensales|porciones|pax)\b/i)
       || s.match(/\b(\d+)\s*(?:personas|raciones|porciones|comensales|servings|pax)\b/i);
  return m ? +m[1] : null;
}

/** Intenta leer una línea de metadatos. Devuelve true si la ha consumido. */
function tryMeta(bare, r) {
  let m;
  if ((m = bare.match(/^(?:raciones|porciones|comensales|personas|rinde|servings|serves|yield|para)\b\s*[:\-]?\s*(.*)$/i))) {
    const n = servingsFrom(bare) ?? (m[1].match(/^(\d+)/) ? +m[1].match(/^(\d+)/)[1] : null);
    if (n && bare.length < 60) { if (!r.servings) r.servings = n; return true; }
  }
  if ((m = bare.match(/^(?:tiempo\s+(?:de\s+)?)?(preparaci[oó]n|cocci[oó]n|cocinado|horno|total|reposo|prep(?:aration)? time|cook(?:ing)? time|total time)\s*[:\-]\s*(.+)$/i)) ||
      (m = bare.match(/^(tiempo)\s*[:\-]\s*(.+)$/i))) {
    const k = m[1].toLowerCase();
    const v = m[2].trim();
    if (v.length > 40) return false;
    if (/^prep/.test(k)) r.prepTime = v;
    else if (/^(cocc|cocin|horno|cook)/.test(k)) r.cookTime = v;
    else if (/^reposo/.test(k)) r.restTime = v;
    else r.totalTime = v;
    return true;
  }
  if ((m = bare.match(/^categor[ií]as?\s*[:\-]\s*(.+)$/i)) || (m = bare.match(/^(?:category|categories)\s*[:\-]\s*(.+)$/i))) {
    r.categories.push(...splitList(m[1]));
    return true;
  }
  if ((m = bare.match(/^(?:etiquetas|tags|palabras clave)\s*[:\-]\s*(.+)$/i))) {
    r.tags.push(...splitList(m[1]).map(t => t.toLowerCase()));
    return true;
  }
  if ((m = bare.match(/^(?:fuente|source|origen|enlace|v[ií]deo|link)\s*[:\-]\s*(\S+)/i)) && /^https?:/.test(m[1])) {
    r.source = m[1];
    return true;
  }
  if ((m = bare.match(/^(?:dificultad|difficulty)\s*[:\-]\s*(.+)$/i))) {
    r.difficulty = m[1].trim();
    return true;
  }
  return false;
}

function hashtagLine(line) {
  const tags = line.match(/#[\p{L}\p{N}_]+/gu) || [];
  const rest = line.replace(/#[\p{L}\p{N}_]+/gu, '').replace(/[\s.,·|]/g, '');
  return tags.length >= 2 && rest.length < 10 ? tags : null;
}

function looksLikeIngredient(s) {
  return s.length <= 90 && (new RegExp(`^(${NUM})`, 'u').test(s) || WORD_RE.test(s) ||
    /\b(al gusto|c\/n|cantidad necesaria|pizca|chorrito|un poco de)\b/i.test(s));
}

/** Convierte las líneas de un bloque (ingredientes o pasos) en elementos. */
export function linesToItems(text, kind) {
  const items = [];
  for (const raw of String(text).split('\n')) {
    const line = raw.replace(/\s+$/, '');
    if (!line.trim()) continue;
    const heading = /^\s*#{1,6}\s+/.test(line);
    let clean = cleanInline(line.replace(/^\s*#{1,6}\s+/, ''));
    const wasBold = /^\s*(?:[-*+•]\s+)?\*\*[^*]+\*\*:?\s*$/.test(line);
    if (kind === 'steps') clean = stripNumbering(stripLead(clean)) || clean;
    else clean = stripLead(clean.replace(/^\s*\d{1,2}[.)]\s+/, ''));
    if (!clean) continue;
    const endsColon = /[:：]\s*$/.test(clean) && clean.length <= 60 && !new RegExp(`^${NUM}`, 'u').test(clean);
    if (heading || wasBold || endsColon) {
      items.push({ type: 'group', text: clean.replace(/[:：]\s*$/, '') });
    } else {
      items.push({ type: 'item', text: clean });
    }
  }
  return items;
}

export function itemsToLines(items) {
  return (items || []).map(it => (it.type === 'group' ? `## ${it.text}` : it.text)).join('\n');
}

export function emptyRecipe() {
  return {
    title: '', description: '', servings: null, prepTime: '', cookTime: '', restTime: '', totalTime: '',
    difficulty: '', categories: [], tags: [], ingredients: [], steps: [], notes: '', source: '', image: '',
  };
}

export function parseRecipeText(input) {
  const r = emptyRecipe();
  const text = String(input || '').replace(/\r\n?/g, '\n').replace(/ /g, ' ');
  const intro = [];      // {text, strong}
  const notes = [];
  let section = 'intro';
  let ingBlock = [];
  let stepBlock = [];
  let stepsNumbered = false;

  for (const rawLine of text.split('\n')) {
    const line = rawLine.trim();
    if (!line) continue;
    if (/^(-{3,}|\*{3,}|_{3,}|={3,})$/.test(line)) continue;

    const tags = hashtagLine(line);
    if (tags) {
      for (const t of tags) {
        const tt = t.slice(1).toLowerCase();
        if (!GENERIC_TAGS.has(tt) && r.tags.length < 8) r.tags.push(tt);
      }
      continue;
    }

    const isHeading = /^#{1,6}\s/.test(line);
    const strong = isHeading || /^\*\*[^*]+\*\*:?$/.test(line);
    const clean = cleanInline(line.replace(/^#{1,6}\s+/, ''));
    const bare = stripLead(clean).replace(/[:：.]\s*$/, '').trim();
    if (!bare) continue;

    const sec = detectSection(bare);
    if (sec) {
      section = sec;
      const n = servingsFrom(bare);
      if (n && !r.servings) r.servings = n;
      continue;
    }

    const metaOk = section === 'intro' || section === 'notes' || (!isBullet(rawLine) && !isNumbered(rawLine));
    if (metaOk && tryMeta(stripLead(clean), r)) continue;

    // "Nota: ..." / "Consejo: ..." en cualquier parte va a notas
    if (/^(notas?|consejos?|truco|tip)\s*[:：]\s*\S/i.test(bare)) {
      notes.push(bare.replace(/^(notas?|consejos?|truco|tip)\s*[:：]\s*/i, ''));
      continue;
    }

    if (OUTRO_RE.test(bare) && section !== 'ingredients') continue;
    if (JUNK_RE.test(bare) || (/https?:\/\//.test(bare) && section !== 'notes' && bare.replace(/https?:\/\/\S+/g, '').length < 40)) continue;

    switch (section) {
      case 'intro':
        if (CHATTER_RE.test(bare) && !strong) continue;
        intro.push({ text: clean, strong, line: rawLine });
        break;
      case 'ingredients':
        ingBlock.push(rawLine);
        break;
      case 'steps':
        if (isNumbered(rawLine)) stepsNumbered = true;
        if (/^\s{2,}\S/.test(rawLine) && isBullet(rawLine) && stepBlock.length) {
          // sub-viñeta de un paso: se añade al paso anterior
          stepBlock[stepBlock.length - 1] += ' ' + stripLead(clean);
        } else {
          stepBlock.push(rawLine);
        }
        break;
      case 'notes':
        notes.push(stripLead(clean) || clean);
        break;
    }
  }

  // Título
  let titleIdx = intro.findIndex(l => l.strong && !CHATTER_RE.test(l.text));
  if (titleIdx < 0) titleIdx = intro.findIndex(l => l.text.length <= 70 && !/[.!?]$/.test(l.text) && !looksLikeIngredient(stripLead(l.text)));
  if (titleIdx >= 0) {
    r.title = stripLead(intro[titleIdx].text).replace(/[^\p{L}\p{N})]+$/u, '').replace(/^(receta( de)?|recipe)\s*[:\-–]\s*/i, '').replace(/[:：]\s*$/, '').trim();
    intro.splice(titleIdx, 1);
  }

  // Sin secciones: clasificación heurística
  if (!ingBlock.length && !stepBlock.length) {
    const desc = [];
    for (const l of intro) {
      const s = stripLead(l.text);
      if (isNumbered(l.line) || s.length > 70) stepBlock.push(l.line);
      else if (looksLikeIngredient(s)) ingBlock.push(l.line);
      else desc.push(l.text);
    }
    r.description = desc.join('\n');
  } else {
    r.description = intro.map(l => l.text).join('\n');
  }

  r.ingredients = linesToItems(ingBlock.join('\n'), 'ingredients');
  r.steps = linesToItems(stepBlock.join('\n'), 'steps');
  if (stepsNumbered) {
    // en recetas numeradas, una línea suelta tras el último paso suele ser un comentario
    while (r.steps.length && r.steps[r.steps.length - 1].type === 'item' && OUTRO_RE.test(r.steps[r.steps.length - 1].text)) r.steps.pop();
  }
  // grupo vacío al final
  for (const list of [r.ingredients, r.steps]) {
    while (list.length && list[list.length - 1].type === 'group') list.pop();
  }
  r.notes = notes.join('\n');

  if (!r.servings) {
    const n = servingsFrom(r.description) || servingsFrom(r.title);
    if (n) r.servings = n;
  }
  r.tags = [...new Set(r.tags.map(t => t.trim()).filter(Boolean))];
  r.categories = [...new Set(r.categories.map(t => t.trim()).filter(Boolean))];
  return r;
}

// ---------------------------------------------------------------- utilidades

export function youtubeId(url) {
  if (!url) return null;
  const m = String(url).match(/(?:youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/|live\/)|youtu\.be\/)([\w-]{11})/);
  return m ? m[1] : null;
}

export function recipeToText(r) {
  const out = [`# ${r.title || 'Receta'}`];
  if (r.servings) out.push(`Raciones: ${r.servings}`);
  if (r.prepTime) out.push(`Tiempo de preparación: ${r.prepTime}`);
  if (r.cookTime) out.push(`Tiempo de cocción: ${r.cookTime}`);
  if (r.restTime) out.push(`Tiempo de reposo: ${r.restTime}`);
  if (r.totalTime) out.push(`Tiempo total: ${r.totalTime}`);
  if (r.difficulty) out.push(`Dificultad: ${r.difficulty}`);
  if (r.categories?.length) out.push(`Categoría: ${r.categories.join(', ')}`);
  if (r.tags?.length) out.push(`Etiquetas: ${r.tags.join(', ')}`);
  if (r.description) out.push('', r.description);
  out.push('', '## Ingredientes');
  for (const it of r.ingredients || []) out.push(it.type === 'group' ? `### ${it.text}` : `- ${it.text}`);
  out.push('', '## Preparación');
  let n = 0;
  for (const it of r.steps || []) out.push(it.type === 'group' ? `### ${it.text}` : `${++n}. ${it.text}`);
  if (r.notes) out.push('', '## Notas', ...r.notes.split('\n').map(l => `- ${l}`));
  if (r.source) out.push('', `Fuente: ${r.source}`);
  return out.join('\n');
}

export function geminiPrompt(link = '') {
  return `Extrae la receta ${link ? 'de este enlace' : 'que te indico'} y devuélvela EXACTAMENTE con este formato, en español, sin ningún texto antes ni después:

# Nombre de la receta
Raciones: (número)
Tiempo de preparación: (por ejemplo 15 min)
Tiempo de cocción: (por ejemplo 30 min)
Categoría: (una o varias: Desayunos, Entrantes, Ensaladas, Sopas y cremas, Arroces y pastas, Carnes, Pescados, Verduras, Postres, Panes y masas, Salsas, Bebidas)
Etiquetas: (palabras clave separadas por comas)

## Ingredientes
- (cantidad) (unidad) (ingrediente)
(si la receta tiene partes, usa subtítulos como "### Para la salsa")

## Preparación
1. (paso)

## Notas
- (consejos, opcional)

Usa números para las cantidades (200 g, 1/2 cucharadita, 2 huevos). Si un dato no aparece, omite esa línea.${link ? `\n\nEnlace: ${link}` : '\n\nReceta:\n'}`;
}
