# Conectar Houselite con Google Calendar

Se hace **una sola vez**, en computadora. Sirve para que las citas lleguen solas al calendario del Android, con su aviso. Para el iPhone no hace falta nada de esto: ahí se usa el enlace de «Mi calendario».

**Nunca mandes las claves por chat, WhatsApp ni foto.** Solo se copian de Google y se pegan en Vercel.

Los botones de Google pueden cambiar un poco de nombre. Si algo no aparece, usa el buscador de arriba de esa página.

## Parte 1: en Google

1. Entra a **https://console.cloud.google.com** con tu cuenta de Google. Si te pide poner tarjeta o activar una prueba gratis, sáltalo: no se necesita.
2. Arriba, abre la lista de proyectos → **Proyecto nuevo**. Nombre: `Houselite` → **Crear**. Revisa que arriba diga «Houselite».
3. En el buscador escribe `Google Calendar API`, ábrela y toca **Habilitar**.
4. En el buscador escribe `Google Auth Platform` y ábrelo. Toca **Comenzar** y llena:
   - Nombre de la app: `Houselite`
   - Correo de asistencia y de contacto: el tuyo
   - Público: **Externo**
5. Entra a **Acceso a los datos** → **Agregar o quitar permisos**. En el cuadro para pegar permisos a mano pon estos dos renglones y guarda:
   ```
   openid
   https://www.googleapis.com/auth/calendar.app.created
   ```
   Con eso la app solo puede usar el calendario «Houselite» que ella misma crea. No ve tus otros calendarios.
6. Entra a **Público** y toca **Publicar app**. Debe decir **En producción**.
   **No la dejes en «Prueba»: la conexión se cortaría cada 7 días.**
   No la mandes a verificar.
7. Entra a **Clientes** → **Crear cliente**:
   - Tipo: **Aplicación web**
   - Nombre: `Houselite`
   - En **URI de redireccionamiento autorizados** (no en «Orígenes») agrega exactamente:
     ```
     https://conta-app-pi.vercel.app/google/callback
     ```
     Si abres la app con otra dirección, agrega también esa, con `/google/callback` al final.
   - Toca **Crear** y **no cierres esa ventana**: ahí salen las dos claves.

## Parte 2: en Vercel

1. En otra pestaña entra a **https://vercel.com** → tu proyecto de Houselite → **Settings** → **Environment Variables**.
2. Agrega estas tres, una por una, para **Production** y marcadas como **Sensitive**:

| Nombre (tal cual) | Qué pegar |
|---|---|
| `GOOGLE_CLIENT_ID` | «ID de cliente» de Google (termina en `.apps.googleusercontent.com`) |
| `GOOGLE_CLIENT_SECRET` | «Secreto del cliente» de Google |
| `CAL_TOKEN_KEY` | Una contraseña inventada de 40 letras y números o más. Usa un generador de contraseñas. No la uses en otro lado ni la cambies después: si cambia, hay que volver a conectar |

3. Ve a **Deployments**, abre el menú **⋯** del primero y toca **Redeploy**. Sin esto no se activan.
   Además usa `DIGEST_KEY` y `CRON_SECRET`, que ya están puestas. Sin `CRON_SECRET` no corre la revisión diaria de las 8:00, que manda al calendario lo que ningún teléfono alcanzó a mandar. Las `VAPID_*` son de los avisos de la app: si faltan, el calendario sigue funcionando, pero no llega el aviso «Vuelve a conectar tu calendario».
4. Avisa por chat solo: «ya quedaron las tres claves». Sin las claves.

## Parte 3: en tu Android

1. Houselite → **Mi calendario** → **Conectar Google Calendar** y escoge tu cuenta.
2. Google puede decir que no verificó la app. Es normal: la app es tuya. Toca **Configuración avanzada** → **Ir a Houselite**.
3. Si sale una casilla del calendario, **déjala marcada** y acepta.
4. Abre la app **Google Calendar** → menú → **Configuración**. Busca el calendario **Houselite** y revisa que esté sincronizado. Revisa también que el teléfono permita notificaciones con sonido a Google Calendar.
5. **Prueba:** haz una cita para dentro de 10 minutos con aviso de 5 minutos, bloquea el teléfono y espera. Luego cámbiala de hora y después bórrala, para ver que también cambia y se quita.

El aviso es el de Google Calendar: suena como notificación. No es un despertador que sigue sonando hasta que lo apagas.

## Si algo falla

- **«redirect_uri_mismatch»**: la dirección del paso 7 no quedó idéntica.
- **Se desconecta cada semana**: quedó en «Prueba». Publícala (paso 6) y conecta otra vez.
- **«Vuelve a conectar»**: Google quitó el permiso, por ejemplo si lo borraste en tu cuenta, o cambió la clave `CAL_TOKEN_KEY`. Toca conectar otra vez; las citas no se duplican.
- **No sale el botón**: falta una clave, falta el Redeploy, o entraste con PIN de empleado.
