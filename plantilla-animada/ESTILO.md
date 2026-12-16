# Estilo de los videos animados de House Lite

Modelo aprobado por Octavio el 16 de diciembre de 2026: `cables_tv.py` (video de los cables de la tele).

## Reglas
- Vertical 1080x1920, 30 fps, unos 20 segundos.
- Dibujos animados, no fotos. Algo se mueve en todo momento.
- El primer cuadro ya muestra el problema y el titulo completo. Nada de pantallas vacias.
- Una sola escena continua: la camara se acerca y se aleja, y los objetos caen, entran o se conectan.
- Un solo tema por video, con 3 detalles como maximo.
- Cierre: antes y despues con linea que se desliza, y una pregunta facil (A o B).
- Logo y WhatsApp (378 170 8278) solo en los ultimos 2 segundos, sin pantalla fija.

## Diseno
- Titulo arriba en franja crema, Montserrat 900: primera linea oscura, segunda en naranja (rojo si es el error).
- Etiqueta naranja "DETALLE 1, 2, 3".
- Colores: crema #F6EEE3, pared #E7DAC7, piso #BFA384, oscuro #2B2018, naranja #E07A2C, rojo #D93A2E, verde #25A95C, madera #9A6236 / #80502B / #4A2E1A / #B57A48.
- Nada importante debajo de y=1700 (lo tapa TikTok).

## Voz y sonido
- Voz "Francisco" de vidIQ, una linea por escena; el dibujo se acomoda a esos tiempos.
- Sonidos de vidIQ en golpes, clics y entradas, mas bajos que la voz.

## Como se hace
1. Guion y voz en vidIQ (scriptLines) para tener los tiempos.
2. Copiar `cables_tv.py`, cambiar escena y tiempos. Cuadros de prueba: `python3 cables_tv.py s 0,2,5`. Video: `python3 cables_tv.py r`.
3. Subir el video sin voz a este repositorio y juntarlo con la voz y los sonidos en vidIQ (compose).
4. Ensenarselo a Octavio antes de programarlo.

Necesita: python3, pillow, numpy, cairocffi, ffmpeg y la fuente Montserrat variable.
