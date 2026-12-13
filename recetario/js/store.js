// Capa de datos: nube (Firebase) si está configurado, o local (IndexedDB) si no.
import { firebaseConfig, useEmulator } from './firebase-config.js';
import { db as localDb, settings as localSettings, DEFAULT_CATEGORIES, newId } from './db.js';

export { newId, localDb };
export const cloudEnabled = !!(firebaseConfig && firebaseConfig.apiKey);

let fb = null;
let auth = null;
let fs = null;
let user = null;
let cache = new Map();
let ready = Promise.resolve();
let catsCache = null;
let unsubs = [];
const changeListeners = new Set();
const authListeners = new Set();
const errorListeners = new Set();

export const onRemoteChange = fn => changeListeners.add(fn);
export const onAuthChange = fn => authListeners.add(fn);
export const onSyncError = fn => errorListeners.add(fn);
export const currentUser = () => user;

function syncError(err) {
  console.error(err);
  errorListeners.forEach(f => f(err));
}

export async function initStore() {
  if (!cloudEnabled) return;
  fb = await import('../vendor/firebase.js');
  const app = fb.initializeApp(firebaseConfig);
  auth = fb.initializeAuth(app, { persistence: [fb.indexedDBLocalPersistence, fb.browserLocalPersistence] });
  fs = fb.initializeFirestore(app, {
    localCache: fb.persistentLocalCache({ tabManager: fb.persistentMultipleTabManager() }),
    ignoreUndefinedProperties: true,
  });
  if (useEmulator) {
    fb.connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
    fb.connectFirestoreEmulator(fs, '127.0.0.1', 8080);
  }
  await new Promise(resolve => {
    let first = true;
    fb.onAuthStateChanged(auth, async u => {
      await setUser(u);
      if (first) { first = false; resolve(); } else authListeners.forEach(f => f(u));
    });
  });
}

async function setUser(u) {
  unsubs.forEach(f => f());
  unsubs = [];
  user = u;
  cache = new Map();
  catsCache = null;
  if (!u) { ready = Promise.resolve(); return; }

  ready = new Promise(resolve => {
    let first = true;
    const done = () => { if (first) { first = false; resolve(); } };
    unsubs.push(fb.onSnapshot(fb.collection(fs, 'users', u.uid, 'recipes'), snap => {
      for (const ch of snap.docChanges()) {
        if (ch.type === 'removed') cache.delete(ch.doc.id);
        else cache.set(ch.doc.id, { ...ch.doc.data(), id: ch.doc.id });
      }
      if (first) done();
      else if (!snap.metadata.hasPendingWrites) changeListeners.forEach(f => f());
    }, err => { syncError(err); done(); }));
    unsubs.push(fb.onSnapshot(fb.doc(fs, 'users', u.uid), snap => {
      const c = snap.data()?.categories;
      if (Array.isArray(c)) catsCache = c;
    }, syncError));
  });
  await ready;
}

// ---------------------------------------------------------------- recetas
const recipeRef = id => fb.doc(fs, 'users', user.uid, 'recipes', id);

// Las escrituras no se esperan: sin conexión, Firestore las guarda en el dispositivo
// y las sube al recuperarla. La caché local se actualiza al momento.
const cloudDb = {
  async all() { await ready; return [...cache.values()]; },
  async get(id) { await ready; return cache.get(id); },
  async put(r) {
    cache.set(r.id, r);
    fb.setDoc(recipeRef(r.id), r).catch(syncError);
  },
  async remove(id) {
    cache.delete(id);
    fb.deleteDoc(recipeRef(id)).catch(syncError);
  },
  async putMany(list) {
    for (let i = 0; i < list.length; i += 400) {
      const batch = fb.writeBatch(fs);
      for (const r of list.slice(i, i + 400)) { cache.set(r.id, r); batch.set(recipeRef(r.id), r); }
      batch.commit().catch(syncError);
    }
  },
};

export const db = {
  all: () => (cloudEnabled ? cloudDb : localDb).all(),
  get: id => (cloudEnabled ? cloudDb : localDb).get(id),
  put: r => (cloudEnabled ? cloudDb : localDb).put(r),
  remove: id => (cloudEnabled ? cloudDb : localDb).remove(id),
  putMany: l => (cloudEnabled ? cloudDb : localDb).putMany(l),
};

export const settings = {
  get categories() {
    if (!cloudEnabled) return localSettings.categories;
    return catsCache ? [...catsCache] : [...DEFAULT_CATEGORIES];
  },
  set categories(v) {
    if (!cloudEnabled) { localSettings.categories = v; return; }
    catsCache = [...v];
    if (user) fb.setDoc(fb.doc(fs, 'users', user.uid), { categories: catsCache }, { merge: true }).catch(syncError);
  },
};

// ---------------------------------------------------------------- cuenta
const AUTH_ERRORS = {
  'auth/invalid-email': 'El email no es válido.',
  'auth/missing-email': 'Escribe tu email.',
  'auth/missing-password': 'Escribe la contraseña.',
  'auth/user-disabled': 'Esta cuenta está desactivada.',
  'auth/user-not-found': 'Email o contraseña incorrectos.',
  'auth/wrong-password': 'Email o contraseña incorrectos.',
  'auth/invalid-credential': 'Email o contraseña incorrectos.',
  'auth/invalid-login-credentials': 'Email o contraseña incorrectos.',
  'auth/email-already-in-use': 'Ya existe una cuenta con ese email. Usa “Entrar”.',
  'auth/weak-password': 'La contraseña debe tener al menos 6 caracteres.',
  'auth/password-does-not-meet-requirements': 'La contraseña no cumple los requisitos de seguridad.',
  'auth/too-many-requests': 'Demasiados intentos. Espera unos minutos.',
  'auth/network-request-failed': 'Sin conexión. Para entrar o crear la cuenta necesitas internet.',
  'auth/operation-not-allowed': 'El acceso con email no está activado en Firebase (revisa la guía, paso 2).',
  'auth/admin-restricted-operation': 'El registro de cuentas nuevas está desactivado en Firebase.',
};
export const authMessage = e => AUTH_ERRORS[e?.code] || `No se ha podido completar (${e?.code || e?.message || 'error'}).`;

export const signUp = (email, pass) => fb.createUserWithEmailAndPassword(auth, email, pass);
export const signIn = (email, pass) => fb.signInWithEmailAndPassword(auth, email, pass);
export const resetPassword = email => fb.sendPasswordResetEmail(auth, email);
export const logOut = () => fb.signOut(auth);
