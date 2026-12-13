// Almacenamiento local (IndexedDB) de recetas y ajustes en localStorage.
const DB_NAME = 'recetario';
const STORE = 'recipes';
let dbp;

function open() {
  if (!dbp) {
    dbp = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'id' });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  return dbp;
}

function tx(mode, fn) {
  return open().then(db => new Promise((resolve, reject) => {
    const t = db.transaction(STORE, mode);
    const store = t.objectStore(STORE);
    let result;
    Promise.resolve(fn(store)).then(r => { result = r; });
    t.oncomplete = () => resolve(result);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error);
  }));
}

const reqP = req => new Promise((res, rej) => { req.onsuccess = () => res(req.result); req.onerror = () => rej(req.error); });

export const db = {
  all: () => tx('readonly', s => reqP(s.getAll())),
  get: id => tx('readonly', s => reqP(s.get(id))),
  put: recipe => tx('readwrite', s => reqP(s.put(recipe))),
  remove: id => tx('readwrite', s => reqP(s.delete(id))),
  putMany: list => tx('readwrite', s => Promise.all(list.map(r => reqP(s.put(r))))),
};

export const DEFAULT_CATEGORIES = [
  'Desayunos', 'Entrantes', 'Ensaladas', 'Sopas y cremas', 'Arroces y pastas', 'Carnes',
  'Pescados', 'Verduras', 'Postres', 'Panes y masas', 'Salsas', 'Bebidas',
];

export const settings = {
  get categories() {
    try {
      const v = JSON.parse(localStorage.getItem('recetario.categories'));
      if (Array.isArray(v)) return v;
    } catch { /* valor corrupto: se usan los predeterminados */ }
    return [...DEFAULT_CATEGORIES];
  },
  set categories(v) { localStorage.setItem('recetario.categories', JSON.stringify(v)); },
};

export function newId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}
