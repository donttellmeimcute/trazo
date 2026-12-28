# Trazo

[**Abrir el editor**](https://donttellmeimcute.github.io/trazo/)

Convierte un texto en apuntes manuscritos, ajusta la tinta y el papel y descarga todas las hojas en un PDF. La aplicación funciona en el navegador, sin cuentas, claves de API ni servicios externos.

## Uso

1. Pega tu texto en el editor. Un primer renglón corto puede funcionar como título. «Más ajustes» permite quitar el resaltado, numerar las hojas y modificar el interlineado.
2. Elige una de las tres letras incluidas o pulsa **Usar mi propia letra**. Puedes probar varias fotos y añadir más de una muestra por letra.
3. Cambia la tinta, la variación y el papel. Las flechas cruzadas cambian los trazos. La vista previa y el PDF comparten la misma composición.
4. Selecciona A4 o Carta. **Descargar PDF** guarda todas las páginas, sin la cinta decorativa del editor.

## Cómo usar una foto

Para empezar, escribe estas letras de molde en un solo renglón y dejando un pequeño espacio entre ellas.

    a b c d e f g h i j k l m n ñ o p q r s t u v w x y z

Recorta la foto alrededor del renglón. Usa tinta oscura, luz pareja y una hoja clara. En el diálogo selecciona el atajo del abecedario. Revisa las miniaturas y toca las que quieras descartar. Puedes repetir el proceso con mayúsculas, vocales acentuadas, signos y números.

También puedes subir un recorte de tus apuntes.

- **Con transcripción**, copia los renglones tal como aparecen en la imagen. El editor separa la tinta del fondo, detecta renglones y estima los cortes entre caracteres. Guarda hasta seis variantes por carácter y alterna entre ellas al componer el documento.
- **Sin transcripción**, se estiman la inclinación, el ancho relativo y el grosor para adaptar una letra base. Esta opción aproxima el estilo.
- Las letras ausentes usan la fuente base. La cursiva conectada, las sombras y las fotos inclinadas pueden producir recortes incorrectos. Para corregirlos, descarta esas muestras y añade una foto más limpia.

## Privacidad y límites

El borrador y las muestras aplicadas se guardan en el almacenamiento local del navegador cuando está disponible. Las imágenes originales se procesan en memoria. Para quitar los recortes guardados, abre «Mi letra» y usa «Borrar muestras». Evita usar firmas o documentos sensibles como muestra.

La aplicación admite 120 000 caracteres por documento y 500 caracteres por foto. El PDF contiene imágenes de las páginas, por lo que el texto no es seleccionable. Los documentos muy largos pueden agotar la memoria de un teléfono.

## Desarrollo

No hay dependencias de ejecución ni pasos de compilación. Desde la raíz del repositorio, ejecuta `python3 -m http.server 8000` y abre [localhost](http://localhost:8000). Para GitHub Pages selecciona la raíz de la rama `main`.

- `app.js` controla el editor, el borrador y la navegación.
- `samples.js` procesa las imágenes y crea el repertorio de letras.
- `paper.js` distribuye los renglones, dibuja el lienzo y genera el PDF.
- `fonts/` contiene subconjuntos latinos de Caveat, Patrick Hand, Kalam y DM Sans, junto con sus licencias SIL Open Font License 1.1.
