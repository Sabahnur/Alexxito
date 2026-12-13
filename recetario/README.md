# Recetario

Recetario personal en forma de PWA (web instalable).

- **Con Firebase configurado** (ver [CONFIGURAR-FIREBASE.md](CONFIGURAR-FIREBASE.md)): cuenta con email y contraseña, recetas guardadas en la nube, sincronización entre dispositivos y uso sin conexión.
- **Sin configurar**: modo local, con las recetas guardadas solo en el dispositivo.

## Funciones

- **Importar texto**: respuestas de Gemini, descripciones de YouTube, textos de Instagram o de webs. Detecta el título, las raciones, los tiempos, las categorías, las etiquetas (también los hashtags), los ingredientes con sus subgrupos, los pasos y las notas, y descarta las frases de relleno ("¡Claro! Aquí tienes…", "Suscríbete…").
- **Compartir desde Android**: con la app instalada, aparece en el menú *Compartir*.
  - Si compartes un texto con la receta, la analiza directamente.
  - Si compartes solo un enlace de YouTube o Instagram, prepara una instrucción para Gemini con ese enlace.
- **Ajuste de raciones**: recalcula todas las cantidades (números, fracciones, rangos como "2-3", cantidades escritas como "media cebolla" y miles como "1.000 g"). No modifica porcentajes, temperaturas ni expresiones como "cortar en 4 trozos".
- **Categorías y etiquetas**, con búsqueda y filtros, y recetas favoritas.
- **Papelera**: las recetas borradas se pueden recuperar durante 30 días.
- **Extras**: tachar ingredientes y pasos mientras cocinas, mantener la pantalla encendida, foto propia (o la miniatura del vídeo de YouTube), compartir una receta como texto y copia de seguridad en JSON.

## Limitaciones

- La app no puede leer por sí sola un enlace de YouTube o Instagram, porque los navegadores lo bloquean sin un servidor intermedio. Para eso se usa Gemini o se copia el texto de la publicación.
- En modo local, los datos viven en el navegador del dispositivo: si borras los datos del navegador, se pierden. Con cuenta en la nube ese riesgo desaparece, pero conviene seguir exportando una copia de vez en cuando.
- Las cantidades que aparecen dentro de los pasos no se ajustan.

## Publicación

Los archivos son estáticos: no hace falta compilar nada. Para instalarla en el móvil tiene que servirse por HTTPS, por ejemplo con GitHub Pages. Después, ábrela en Chrome para Android y elige *Menú → Instalar aplicación*.

## Archivos

- `js/parser.js`: análisis de texto y escalado de cantidades.
- `js/store.js`: datos en la nube (Firebase) o en local (`js/db.js`).
- `js/firebase-config.js`: configuración de tu proyecto de Firebase.
- `firestore.rules`: reglas de seguridad (cada usuario solo accede a lo suyo).
- `vendor/firebase.js`: SDK de Firebase 13.5.0 empaquetado (licencia Apache-2.0), para que la app no dependa de servidores externos al cargarse.
