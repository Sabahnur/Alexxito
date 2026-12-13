// Configuración de Firebase. Sigue los pasos de CONFIGURAR-FIREBASE.md y sustituye `null`
// por el objeto que te da la consola de Firebase, por ejemplo:
//
// export const firebaseConfig = {
//   apiKey: "AIza...",
//   authDomain: "mi-recetario.firebaseapp.com",
//   projectId: "mi-recetario",
//   storageBucket: "mi-recetario.firebasestorage.app",
//   messagingSenderId: "1234567890",
//   appId: "1:1234567890:web:abc123",
// };
//
// Estos datos no son secretos: identifican el proyecto. Lo que protege tus recetas son las
// reglas de seguridad (firestore.rules), que solo dejan a cada usuario leer y escribir lo suyo.
// Mientras esto sea `null`, la app funciona en modo local (solo en este dispositivo).

export const firebaseConfig = null;

// Solo para pruebas con el emulador local de Firebase.
export const useEmulator = false;
