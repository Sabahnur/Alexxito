# Recetario

Recetario personal en forma de PWA (web instalable). Las recetas se guardan solo en el dispositivo: no hay servidor ni cuentas.

## Funciones

- **Importar texto**: respuestas de Gemini, descripciones de YouTube, textos de Instagram o de webs. Detecta el título, las raciones, los tiempos, las categorías, las etiquetas (también los hashtags), los ingredientes con sus subgrupos, los pasos y las notas, y descarta las frases de relleno ("¡Claro! Aquí tienes…", "Suscríbete…").
- **Compartir desde Android**: con la app instalada, aparece en el menú *Compartir*.
  - Si compartes un texto con la receta, la analiza directamente.
  - Si compartes solo un enlace de YouTube o Instagram, prepara una instrucción para Gemini con ese enlace.
- **Ajuste de raciones**: recalcula todas las cantidades (números, fracciones, rangos como "2-3", cantidades escritas como "media cebolla" y miles como "1.000 g"). No modifica porcentajes, temperaturas ni expresiones como "cortar en 4 trozos".
- **Categorías y etiquetas**, con búsqueda y filtros, y recetas favoritas.
- **Extras**: tachar ingredientes y pasos mientras cocinas, mantener la pantalla encendida, foto propia (o la miniatura del vídeo de YouTube), compartir una receta como texto y copia de seguridad en JSON.

## Limitaciones

- La app no puede leer por sí sola un enlace de YouTube o Instagram, porque los navegadores lo bloquean sin un servidor intermedio. Para eso se usa Gemini o se copia el texto de la publicación.
- Los datos viven en el navegador del dispositivo. Si borras los datos del navegador, se pierden: usa *Ajustes → Exportar copia* de vez en cuando.
- Las cantidades que aparecen dentro de los pasos no se ajustan.

## Publicación

Los archivos son estáticos: no hace falta compilar nada. Para instalarla en el móvil tiene que servirse por HTTPS, por ejemplo con GitHub Pages. Después, ábrela en Chrome para Android y elige *Menú → Instalar aplicación*.
