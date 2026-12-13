# Activar cuentas y guardado en la nube (Firebase)

Se hace una sola vez y lleva unos 10 minutos. Necesitas una cuenta de Google. El plan gratuito de Firebase (Spark) no pide tarjeta: si se alcanzan sus límites, el servicio se detiene en lugar de cobrar.

> Los nombres de los menús de la consola de Firebase pueden variar un poco según la versión.

## 1. Crear el proyecto

1. Entra en <https://console.firebase.google.com> y pulsa **Crear un proyecto**.
2. Ponle un nombre, por ejemplo `mi-recetario`.
3. Google Analytics no hace falta: puedes desactivarlo.

## 2. Activar el acceso con email y contraseña

1. En el menú lateral: **Compilación → Authentication → Comenzar**.
2. Pestaña **Método de acceso** → **Correo electrónico/contraseña** → **Habilitar** → **Guardar**.
   Deja desactivado "Vínculo de correo electrónico (acceso sin contraseña)".

## 3. Crear la base de datos

1. **Compilación → Firestore Database → Crear base de datos**.
2. Ubicación: para España, `eur3 (europe-west)` o `europe-southwest1 (Madrid)`. **No se puede cambiar después.**
3. Elige **modo de producción**.

## 4. Poner las reglas de seguridad

1. En Firestore, pestaña **Reglas**.
2. Borra lo que haya, pega el contenido del archivo [`firestore.rules`](firestore.rules) y pulsa **Publicar**.

Estas reglas solo permiten a cada usuario leer y escribir sus propias recetas. Sin ellas, la base de datos rechaza todo o queda expuesta.

## 5. Conectar la app

1. Pulsa el engranaje → **Configuración del proyecto**.
2. En **Tus apps**, pulsa el icono web `</>`. Ponle un nombre y **no** marques Firebase Hosting.
3. Te mostrará un bloque `const firebaseConfig = { apiKey: ..., authDomain: ..., ... }`.
4. Copia ese objeto en [`js/firebase-config.js`](js/firebase-config.js), sustituyendo `null`.

Estos datos no son secretos: identifican el proyecto y pueden estar en un repositorio público. Lo que protege tus recetas son las reglas del paso 4.

## 6. Primer uso

1. Publica la app con el archivo ya modificado y ábrela.
2. Pulsa **Crear cuenta**, con tu email y una contraseña de al menos 6 caracteres.
3. Si tenías recetas guardadas en modo local en ese dispositivo, la app te ofrecerá subirlas a tu cuenta.
4. En otros dispositivos, entra con el mismo email y contraseña.

## Opcional: que nadie más pueda usar tu base de datos

Con las reglas del paso 4, nadie puede ver tus recetas. Pero cualquiera que encuentre la web podría crearse una cuenta y guardar sus propios datos en tu proyecto, gastando tu cuota gratuita. Puedes comprobar en **Authentication → Usuarios** si hay cuentas que no son tuyas.

Para limitarlo a tu email, cambia en las reglas cada

```
allow read, write: if request.auth != null && request.auth.uid == uid;
```

por

```
allow read, write: if request.auth != null && request.auth.uid == uid
                   && request.auth.token.email == 'tu-email@ejemplo.com';
```

y vuelve a publicarlas. (Esta variante no la he probado con el emulador; las reglas del archivo sí.)

## Qué protege y qué no

- **Protege** frente a perder o cambiar de móvil, borrar los datos del navegador o desinstalar la app.
- **Funciona sin conexión**: los cambios se guardan en el dispositivo y se suben al recuperar la conexión.
- **Papelera**: una receta borrada se puede recuperar durante 30 días desde *Ajustes*.
- **No protege** frente a borrar algo de la papelera, frente al cierre o borrado de tu proyecto de Firebase, ni frente a perder el acceso a tu cuenta de Google. Por eso conviene seguir usando *Ajustes → Exportar copia* de vez en cuando.
- **Olvido de contraseña**: en la pantalla de acceso pulsa "He olvidado mi contraseña". Firebase envía el correo; revisa también la carpeta de spam.

## Límites del plan gratuito

Según mi información, el plan gratuito incluye aproximadamente 1 GiB de almacenamiento y decenas de miles de lecturas y escrituras al día; para un recetario personal sobra. Las fotos se guardan comprimidas dentro de cada receta (cada receta tiene un límite de unos 1 MB).
