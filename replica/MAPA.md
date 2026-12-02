# Mapa rápido de Houselite (leer esto antes de explorar el código)

App de House Lite (carpintería, Tepatitlán). Usuarios: el dueño y su esposa (acceso total). Todo en español de México.
Código en `app/` (Vite + React + TS + Dexie, PWA local-first, sincroniza con Supabase). Dinero siempre en centavos.

## Cómo publicar (permiso total del dueño para desplegar)
1. `cd app && npx tsc -b && npx vitest run && npm run lint` (lint: solo importan los `error`).
2. Commit en la rama `ccr-7a4e6d58-c3itnk` y `git push origin ccr-7a4e6d58-c3itnk`.
3. Deploy: `POST https://api.vercel.com/v13/deployments?teamId=team_XJBTmEDSPoN4lS49XMb1d62O` con
   `{"name":"conta-app","project":"conta-app","target":"production","gitSource":{"type":"github","repoId":1468031099,"ref":"ccr-7a4e6d58-c3itnk","sha":"<HEAD>"}}`
   y esperar `readyState=READY` en `/v13/deployments/<id>`. Producción: https://conta-app-pi.vercel.app
4. Las notificaciones de Vercel en el PR #7 son rutina: contestar en una línea.

## Supabase (proyecto `opgiubxgxmzyjatexfzg`)
- SQL: `POST https://api.supabase.com/v1/projects/opgiubxgxmzyjatexfzg/database/query` con `{"query": "..."}` (el proxy pone la llave).
- Tras crear funciones RPC: `notify pgrst, 'reload schema';`.
- Datos de la app: tabla `sync_row (business_id, tbl, id, data jsonb, deleted_at)`. Una tabla nueva de Dexie debe ir en
  `sync_table_kind()` (última versión en `0009_appointments.sql`), en `src/sync/tables.ts` (ROW_TABLES) y en `BACKUP_TABLES`.
- Migraciones en `app/supabase/migrations/` (0001…0017; 0014 = cotizador en línea y respaldos `business_backup`; 0015 = txn de 8 días para el resumen del domingo; 0016 = galería con foto de antes). Aplicarlas a mano con la API de arriba.

## Secretos en Vercel (nunca pedirlos por chat; generarlos y subirlos con curl sin imprimirlos)
`ANTHROPIC_API_KEY`, `VAPID_PUBLIC_KEY/PRIVATE_KEY/SUBJECT` (avisos push), `DIGEST_KEY` (hash en tabla `digest_key`),
`CRON_SECRET` (cron 8:00 = `0 14 * * *` UTC en `vercel.json`), `FACTURAPI_KEY` (opcional, aún sin poner).
Node `fetch` no pasa por el proxy: para APIs externas usar `curl`.

## Funciones del servidor (`app/api/`, archivos con `_` no se publican; imports con `.js`)
- `assistant.ts` chat (Haiku 5.5, herramientas en `_tools.ts`; caché: punto en `system`, punto en el resumen y `cache_control` automático; el resumen se congela por conversación en `Assistant.tsx` — no meter nada que cambie en cada mensaje; `answer()` exportado para medir `usage`; el prompt trae el mapa de pantallas).
  Resumen: `src/data/assistant.ts` + `assistantMore.ts` (agenda, corte, meta, capacidad, impuestos, retacera, ganancias…).
  Ojo: las acciones originales (venta, gasto, abono, cotización, estado de cotización, pago del taller, producto, contacto) van en `strict`; obra y las nuevas no (con todas, la API da «compiled grammar is too large»); las demás las completa `fillDefaults`.
  Acciones en `src/data/actions.ts` (al agregar una sección nueva: sumarla al resumen y, si se puede hacer algo, una herramienta). `furniture.ts` foto→mueble y
  `ticket.ts` foto de ticket (Sonnet 5.5, salida JSON). La foto reconoce de todo: catálogo en `src/data/photoCatalog.ts` (Bases sin prefijo en mm, `cot_*` Cotizar en cm, `srv_*` servicios, `prod_*` inventario, `tabla_picar`) y `photoIntent` decide qué abrir; `analyze()` exportado para probar. `push.ts` avisos. `daily.ts` resumen 8:00 (`src/data/digest.ts`, sin Dexie).
- `seguimiento.ts` (/s/<token>, obra para el cliente), `galeria.ts` (/g/<token>), `cotizacion.ts` (/c/<token>), `cotiza.ts`
  (/cotiza/<leadToken>, cotizador en línea → pedido «web» + push), `factura.ts` (Facturapi CFDI 4.0). `daily.ts` también hace el respaldo semanal.
- Rewrites en `vercel.json`; rutas públicas también en `navigateFallbackDenylist` de `vite.config.ts`.

## Datos (`app/src/data/`) — las pantallas solo usan esta capa
ventas/gastos `transactions.ts` · abonos `debts.ts` (libro: editar = anular y reanotar) · cotizaciones `quotes.ts` +
seguimiento `followup.ts` · obras `jobs.ts` (etapas, fotos, costos reales, `materialUse.ts`, postventa `aftersale.ts`) ·
agenda `agenda.ts` · material del taller `materials.ts` (vive en `business.materials`) · tickets `ticket.ts` (+ precios al
cotizador `purchaseList.ts`) · pedido de material `purchaseList.ts` · retacera `offcuts.ts` (mm, en `business.offcuts`) ·
Bases `bases.ts` (mm; `opts.tablero` melamina/MDF/madera, precios `hojaMdf`/`hojaMadera`/`barnizM2`/`hBarniz`; plantilla `recepcion` = barra de recepción recta o en L con cajoneras, y `Built.extras` para tira LED, fuente y lambrín con precios `ledML`/`ledFuente`/`lambrinM2`) y despiece `cutlist.ts` (cm) · cotizador `quoter.ts` (barra de recepción directa en Cotizar: `RECEPTION_KEY`, `receptionState` → mismo cálculo que Bases; tablas de picar: `BOARD_KEY`, `boardUnitCents`, precio directo por cm²) · corte/meta `cashcut.ts` · galería `gallery.ts` +
`galleryCats.ts` · factura `invoicing.ts` · acciones del asistente `actions.ts`/`assistant.ts` · datos de pago `payinfo.ts` · opciones y enlace de cotización
`quoteOptions.ts` (pública en `api/cotizacion.ts`, /c/<token>) · capacidad del taller `capacity.ts` · impuestos `taxes.ts` · cotizador en línea `leads.ts`/`leadTypes.ts` ·
lista para instalar y ruta del día `fieldwork.ts` · favoritos de Bases `favorites.ts` · campañas `campaigns.ts` (/campanas) ·
ganancia por hora `hourProfit.ts` · respaldos de la nube `sync/cloudBackup.ts` (tarjeta en Más) · dinero de 4 semanas `forecast.ts` (Corte) ·
etiquetas de piezas `labels.ts` · plano acotado `ui/Plan2D.tsx` · muestrario `swatches.ts` (+ `Quote.color`) · maquinaria `machines.ts` ·
material automático al pasar a Corte `autoUseOnCut` en `materialUse.ts` · antes/después `QuoteJob.before` · resumen del domingo `buildWeekly` en `digest.ts`.
Material necesario `materialNeeds.ts` (/material-necesario: obras por cortar del Cotizador, Bases, estimado por metro (`est`) y `QuoteJob.extraMaterial` a mano; `QuoteJob.materialList` = lista editada (manda sobre el cálculo, con `materialId` del taller; se descuenta al pasar a Corte) — tarjeta `ui/JobMaterial.tsx` en cada obra contra Material del taller, reparto por fecha, pedido por proveedor) ·
Buscador general `search.ts` (/buscar, lupa en el encabezado) · plan de la semana `weekPlan.ts` (/plan, `QuoteJob.planDays`).
Taller de la obra `workshop.ts` + `pages/Shop.tsx` (/taller/<id>: modo corte paso a paso y por voz, avance por pieza en `QuoteJob.pieceState`, etiquetas con QR `qr.ts` + `ui/printHtml.ts` que abren /taller/<id>?p=<n>, plano de perforaciones, hoja de armado) ·
cambios a media obra `changes.ts` + `ui/JobChanges.tsx` (`QuoteJob.changes`; el cliente acepta en /s/<token>, RPC `public_accept_change`, migración 0017; al aceptar se suma un renglón «Cambio: …» a la cotización) · /s/<token> también muestra garantía, cuidados y servicio (QR para pegar en el mueble desde el enlace de seguimiento) ·
Herramientas `pages/Tools.tsx` (/herramientas: medidas de taller `shopCalc.ts` (espacios iguales, puertas, cajones), más cálculos `shopCalc2.ts` + `pages/ToolsMore.tsx` (pie tablar, torre de cajones, corredizas, escuadra, lambrín, pandeo de repisa, piezas por hoja, cubrecanto, ángulo, alturas de closet, LED, barniz, pulgadas) y nivel de burbuja con `devicemotion`, ¿me conviene? `worth.ts`, foto con medidas → `Quote.measurePhotos` (`measurePhotos.ts`), montaje del mueble sobre la foto) ·
revisión antes de enviar `quoteCheck.ts` + `ui/QuoteCheckCard.tsx` (reglas locales, sin IA) · chat de WhatsApp → cotización: `api/furniture.ts` regresa `client` y `ui/PhotoQuote.tsx` guarda al cliente y agenda.
Liquidar una obra `settle.ts` (`settleJob`): el botón «Ya lo liquidaron», pasar a la etapa «liquidado» y el asistente anotan el dinero (cotización → venta pagada con `convertQuote`; venta fiada → abono del saldo); `setJobPaid` solo queda para quitar la marca.
Lote 22 (`pages/ToolsShop.tsx`, pestañas nuevas de /herramientas): hoja de visita `visitSheet.ts` (→ `Quote.visit`, desplome con `ui/useTilt.ts`), relojes `timers.ts` (localStorage, avisan con la app abierta), herramientas `toolsInv.ts` (`business.tools`), `insights.ts` (horas reales vs cotizadas → `applyHours`, desperdicio, ¿qué pasa si?). En la obra `ui/JobNotes.tsx`: bitácora (`QuoteJob.log`), receta de acabado (`QuoteJob.finish`) y repetir obra `repeatJob.ts`. Peso del mueble `furnitureWeight` en /taller. `useWakeLock` mantiene la pantalla encendida en /taller y /herramientas. El flete por distancia ya existía: campo km del Cotizador con `cfg.km`.
Lote 23: `shopCalc3.ts` + `pages/ToolsCalc3.tsx` (puerta de tambor y marco con los claros del dueño: 15 mm de claro total, marco = muro + 10 mm, cabecera completa y marcos rebajados; puerta de marco y tablero, barras, cubierta maciza, movimiento de madera, unión, escalera, zoclos, mesas, medidas estándar) · modo presentación `pages/Present.tsx` (/presentar/<id>) · `reprice.ts` (costo de hoy vs `quoter.costCents`, tarjeta en `QuoteCheckCard`) · muestrario con `Swatch.kind = 'herraje'` · `ics.ts` (cita al calendario) · póliza de garantía en `ui/JobNotes.tsx` · tarjeta QR `BusinessCard` en ToolsShop.
Cotizar una casa `house.ts` + `pages/House.tsx` (/casa, también `?id=` para reabrir): plantilla de casa típica (`houseTemplate`), renglones que se prenden o apagan, precio por metro lineal o pieza con `calcQuote` (o a mano), medida de corte de puerta y marco (`doorCut`), borrador en localStorage y una sola cotización con `Quote.house`.
Casa, lote 24: `api/plan.ts` (foto del plano → renglones, Sonnet 5.5 con JSON) + `readHousePlan`; `house2.ts` (plantillas de fábrica y `business.houseTemplates`, `byRoom`, duplicar/mover, `multiHouse` y `volumeDiscount`, `pricePerM2` con `Quote.houseInfo`, `installPlan` → citas, `boxLabels`); `HouseLine.corners` (cocina en L/U) y `cajas`. `truck.ts` + `TruckFit` (`business.truck`). `weather.ts` (Open-Meteo, sin llave) en la Agenda.
Diseñador 3D `design.ts` (árbol de columnas/niveles y relleno por espacio → `layoutDesign` da cajas 3D, piezas y herrajes; vive en Bases como plantilla `disenador` con `BaseState.design`, así que precio, despiece, taller y material salen igual que en Bases) + `pages/Designer.tsx` (/disenar, diseños en `business.designs`) + `ui/Design3D.tsx` (three.js 0.169, carga diferida; color o textura del muestrario; puertas y cajones se abren).
Cocina en 3D `kitchen3d.ts` (paredes como marcos en el plano: L = B a la derecha viendo a -x desde el esquinero; U = A izquierda, B fondo, C derecha; módulos de `kitchen.ts` → cajas con zoclo, cubierta corrida, alacenas sobre los bajos, refri, tarja y parrilla; `Box.face` para frentes que ven a otra pared) + `pages/KitchenDesigner.tsx` (/cocina-3d); precio y despiece con Bases `cocina` y `kitchen.modules`.
Despiece y corte `cutProject.ts` + `pages/CutPlanner.tsx` (/cortes): estilo Cortecloud (plataforma de pedidos de Tabylam y otros); materiales y piezas con cantos c1/c2/l1/l2 (D/G), cazoletas, perforaciones Ø5 y ranura; optimiza con `packSheets` por material; cotiza tableros + canto + servicio (`business.cutPrices`); exporta JSON de Cortecloud `{"parts":[{quantity,c,l,function,complement,c1..l2,material,machining}]}` (formato tomado de un ejemplo público, sin la guía oficial: revisar la primera importación), CSV, etiquetas y WhatsApp; guardados en `business.cutProjects`.

Plano del cuarto `room.ts` + `pages/RoomPlanner.tsx` (/plano, también «Plano» en cada cuarto de /casa con `?cuarto=`): cuarto recto o en L (`corners`, `wallsOf` con normal hacia adentro), puertas y ventanas por pared (`Opening`), muebles `RoomItem` (x,z = esquina del espacio que ocupa ya girado, `rot` 0/90/180/270, `y` para colgados); `CATALOG` con los tuyos (tipo del cotizador → precio con `linePrice` de house.ts) y de referencia; `newItem` busca lugar contra una pared sin tapar puertas/ventanas; `snapMove` (1 cm, se pega a paredes y muebles), `rotate`, `gaps`; `roomWarnings` (encimados, se sale, estorba puerta, tapa ventana, pasillo < 90 cm, huecos chicos contra la pared); `roomBoxes` → cajas para `Design3D` (roles nuevos piso/vidrio/ref/colchon/tela/madera, props `wallColor`/`floorColor`; las paredes llevan `face` = hacia dónde queda el cuarto y Design3D hace transparente la que queda entre la cámara y el cuarto; muros por fuera de la medida interior, también en el plano SVG). Puertas con `swing` in/out y `hinge` a/b (izquierda/derecha viendo la pared desde adentro); hacia afuera su zona queda fuera del cuarto; diseños 3D y cocina 3D entran con `fromDesign` y se ven igual (`localBoxes` + `rot90`). `roomLines`/`mergeLines` pasan los muebles a «Cotizar una casa» (borrador `houselite-casa-<id>`, id `p-<item>` o `lineId`, sin duplicar); `fromHouse` trae lo apuntado de ese cuarto. Guardados en `business.rooms`; borrador `houselite-plano-<id>`.

Plano, lote 2 (`room2.ts`): contactos/apagadores/agua/desagüe/gas por pared (`RoomState.fixtures`, `fixtureWarnings`: tapado por un mueble, baño lejos de su salida, estufa lejos del gas), columnas/vigas/bajadas (`RoomState.obstacles`, en room.ts como `obsItems` para encimados, acomodo y pegarse), escuadra con diagonales (`squareness`: corrimiento = (d1²−d2²)/(4·largo)) y desplome por pared (`plomo`), `allWarnings` junta todo. «Acomodar solo» `arrangeOptions` (presets `ARRANGE_PRESETS`; prueba 4 lados × 2, burós junto a la cama, TV frente al sofá/cama, tele encima del mueble de TV, mesa frente al sofá, silla frente al escritorio; ordena por avisos). Opciones A/B: `items` es la que se ve, las demás en `variants` (`addVariant`/`switchVariant`/`removeVariant`); al guardar cotización va la más barata y todas como `quote.options`. `planSvg`/`planSvgInner` (SVG en texto para miniaturas, comparación, casa completa) e `installerHtml` (hoja numerada con lugar de cada mueble, puertas, contactos, columnas y avisos). «Caminar adentro»: prop `walk` de Design3D (cámara a 1.6 m en la primera puerta, flechas para avanzar). Medir con la cámara: `ui/arMeasure.ts` (WebXR immersive-ar + hit-test, botón en LaserButton solo si el teléfono lo soporta; sin probar en un teléfono real).

Plano de toda la casa `houseplan.ts` + `pages/HousePlanner.tsx` (/plano-casa): `HousePlan {rooms: {roomId, ox, oz}}` con referencia a `business.rooms` (editar un cuarto = abrirlo en /plano y guardarlo), `snapRoom` pega pared con pared (+100 mm de muro) o alinea orillas, `houseBoxes` junta los 3D; guardados en `business.housePlans`.

3D para el cliente: `quote.view3d` (`data/view3d.ts`: `makeView` empaca cajas con `packBoxes`, `attachView` al guardar cotización desde Diseñador, Cocina 3D, Plano y Casa), `ui/Quote3D.tsx` en el detalle de la cotización (ver y «Mandar link del 3D por WhatsApp», crea `view3d.token` solo al tocar). Página pública `api/ver3d.ts` (/v/<código>, three desde jsdelivr) con RPC `public_view3d` (migración 0018).

Medidor láser `ui/laser.ts` + `ui/LaserButton.tsx` (en /plano, /casa y Herramientas → Medidas): Web Bluetooth (solo Chrome Android), Bosch GLM (servicio `00005301-…-534f46540000`, paquete C0 55 10, float en byte 7) y Leica DISTO (`3ab10100-…`, float en m). La medida cae en el último campo numérico tocado (`data-unit="m"|"cm"`, si no mm) y brinca al siguiente. Sin probar con un medidor real.
Barra de abajo: Inicio, Balance, asistente, Deudas, Cotizador, Más (el dueño pidió Cotizador en vez de Inventario).
Vista 3D: `ui/Furniture3D.tsx` (en Bases). Ficha del cliente: `ui/ClientHistory.tsx`. Historial de precios: `WorkMaterial.history` + `priceRises`.

## Pantallas (`app/src/pages/`) y piezas (`app/src/ui/`)
Inicio `Home.tsx` (avisos) · Obras `Jobs.tsx` · Agenda · Galería · Corte (`CashCut.tsx`) · Material (`Materials.tsx`:
ticket, pedido, retacera) · Asistente (voz `speech.ts`, dictado `dictation.ts`) · barra con botón central del asistente
`ui/Layout.tsx`. Avisos push: `sync/push.ts` + `ui/jobNotify.ts` (ventas y abonos también al que registra).

## Preferencias del dueño
- Quiere todo hecho y publicado; explicaciones cortas, en español sencillo.
- Trabaja melamina de 15 mm, nunca de 16 (lo de fábrica es 15; `quoterSettings` pasa un 16 guardado a 15).
- Los tickets se anotan con la fecha del ticket; el gasto va a la categoría «Material» con su proveedor.
- Nada de mensajes automáticos a clientes: los enlaces y mensajes solo se mandan cuando él toca el botón.
- No hay empleados (solo él y su esposa). WhatsApp Business (Meta) sigue pendiente de que cree la cuenta.

## Pruebas en navegador
`npm run build` y `npx vite preview --port 41xx`; Playwright con negocio nuevo (llenar «Nombre del negocio *» → «Empezar»).
Para APIs públicas se pueden insertar filas de prueba en `sync_row` con un `business_id` falso y borrarlas al final.

## Lote de mejoras (diciembre 2026)
- **Guardados en su propia fila**: planos (`room`), diseños 3D (`design`), casas (`housePlan`) y despieces (`cutProject`) viven en la tabla sincronizada `doc` (`data/docs.ts`: `listDocs`, `saveDoc`, `removeDoc`, `migrateDocs`; hook `ui/useDocs.ts`). Ya no dentro de `business` (ahí ganaba la última escritura de toda la fila y se perdían cambios entre teléfonos). `App.tsx` migra solo lo que quede en el negocio. Migración 0019 agrega `doc` a `sync_table_kind`. Un teléfono con la app vieja no sabe de `doc`: debe actualizarse (se actualiza sola al abrirla).
- **Pantallas por separado**: todas las rutas de `App.tsx` con `React.lazy` (menos Inicio, Bienvenida y UserGate), `Suspense` en `Layout`. Paquete inicial 445 → 128 KB gz.
- **Menú Más** en grupos (`MENU` en `pages/More.tsx`), nombres nuevos: «Lista de cortes» (antes Despiece y corte), «Qué comprar» (Material necesario), «Pagos fijos» (Pagos del taller), «Corte de caja» (Corte y meta), «Productos que vendes» (Inventario). Empleados ya no sale en el menú (la ruta sigue).
- **Cotizar una casa**: cuartos plegables (`details.house-room`), renglones cerrados con resumen y «Editar», barra `sticky-total` con total y Guardar.
- **Pantallas cortas**: `ui/Fold.tsx` (sección que se abre) en Datos del negocio; `details.mini-fold` en Cotizador (material/horas extra, cómo se arma el precio, boceto) y Plano (muebles de referencia, colores).
- **Inicio**: pendientes ordenados por importancia en una sola lista (`alerts` en `Home.tsx`, 5 visibles y «Ver más»). Gasto y venta rápida con botones «Repetir» de lo más usado (`data/quick.ts`).
- **Teléfono chico**: `.content` con `minmax(0,1fr)`, tablas `.cut-table` se deslizan dentro de su tarjeta en ≤420 px.
- Arreglado: abrir una cotización sin título dejaba la pantalla en blanco (`categoryOf` de `galleryCats.ts`).
- **Mi dinero** (`data/personal.ts` + `pages/MyMoney.tsx`, /mi-dinero, solo dueño): de cada cobro (venta de contado o abono, igual que el balance) sale tu sueldo: en ventas que vienen de una cotización del cotizador, la proporción de mano de obra (`quoteLaborShare` con `calcQuote`); en lo demás `business.personal.pct` (o siempre el % en modo 'fijo'). `businessSplit` = cobrado − gastos − sueldo = le queda al negocio. Te debe el negocio = sueldo desde `personal.desde` − retiros. Tu bolsa: movimientos `PMove` (gasto / ingreso / retiro) en `doc` tipo 'pmove'. **El retiro («Me pagué») sí sale del negocio**: crea un gasto categoría «Nómina» con `ownerPay: true` (`move.expenseId`; al borrar el movimiento se anula el gasto; `syncOwnerPay` se lo pone a retiros viejos). `businessSplit` no cuenta esos gastos dos veces (ya están en «tu sueldo»). Los gastos personales y otros ingresos no tocan el negocio.
- **Mesa de picnic**: trabajo integrado del Cotizador (`PICNIC_KEY = 'mesa_picnic'` en quoter.ts, `form.picnic`/`snapshot.picnic`, rama en `calcQuote` como la barra de recepción: material y horas de `picnic()` × cantidad de mesas por `calcJob` de «otro»; campos en `ui/PicnicPanel.tsx` → `PicnicFields`; precios de la madera en localStorage `houselite-picnic`). **Preferencia del dueño: todo cotizador nuevo va DENTRO del Cotizador (una opción más de «¿Qué se va a hacer?») con su precio y su mensaje para compartir directo, nunca en una pestaña o pantalla aparte con «pasar al cotizador».** Herramientas → Más cálculos tiene «Mezcla de cemento» (`mortarMix`).
