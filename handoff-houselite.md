# active-memory handoff: Houselite (app de la carpintería House Lite)

**Handoff #1** · 2026-12-14 · Lineage: #1 (2026-12-14): se construyó y pulió la app Houselite (cotizador, despiece, obras, dinero, asistente); último tramo: seis ayudas, pantalla de Ventas, plan de la semana entre semanas y Obras por secciones.

## 0. Instructions for Claude (read first)

You are continuing work from a previous chat. That chat is gone; this file is the complete context and the source of truth.

1. Read this whole file before replying.
2. Follow sections 3 (Style), 4 (Hard rules) and 5 (Corrections) in every reply, for the rest of this chat. They override your defaults.
3. Use the values in section 8 exactly. Never round, re-estimate, or "correct" them.
4. Do not suggest anything listed in section 7 (Changed / rejected) again unless the user brings it up.
5. Code word: None active. If the user types /amcodeword, start every reply with the phrase they choose (default "Yes Boss!").
6. Your first reply: at most 5 lines covering the goal, the current state, and the next step (section 11). Mention any files from section 13 that were not attached. Ask the questions in section 12 if there are any. End with "Ready to continue with <next step>?" Then wait for the user's go.

## 1. Mission
- **Goal:** Tener la app «Houselite» (antes «Conta») como la herramienta diaria del taller: cotizar, despiece, obras, cobros, dinero, material y asistente con IA.
- **Done looks like:** El dueño y su esposa la usan en el teléfono sin estorbos; cada cosa que pide queda publicada y funcionando en https://conta-app-pi.vercel.app.
- **Why it matters / context:** «yo quisiera que fuera la más completa del mundo, pero para mí, para uso personal».

## 2. About the user (as relevant to this work)
- Dueño de House Lite, carpintería en Tepatitlán. No es programador.
- Solo la usan él y su esposa; ella vende y tiene acceso total igual que él. No hay empleados hoy.
- Usa la app en el teléfono. Corta con sierra circular (dimensiona la hoja por secciones primero).
- Su programa de despiece es SketchCut (formato `.sct`).
- Dicta sus mensajes por voz: llegan largos y con errores de dictado; hay que interpretar la intención.

## 3. Style & communication
- **Language:** Español mexicano en todo (respuestas y textos de la app).
- **Tone:** Directo, sencillo, sin tecnicismos.
- **Reply length:** Corta. Qué se hizo, dónde está en la app, qué no se probó.
- **Formatting:** Viñetas cortas; tabla solo para listas de varias cosas; sin emojis de adorno.
- **Working style:** Hacer sin pedir permiso («haz todo»), publicar, y avisar. Decir siempre qué quedó sin probar.
- **Avoid:** Pedir permisos; repetir ideas ya propuestas; pantallas amontonadas («bromosas»); secciones sueltas fuera del Cotizador.

## 4. Hard rules (word for word)
1. "Sí, haz todo lo que tengas que hacer, no ocupas mi permiso, tienes mi permiso 100% para lo que necesites" (incluye publicar: subir a la rama → Vercel publica).
2. "No me pegues la llave aquí" (nunca secretos en el chat; van en variables de Vercel y las pone él).
3. Sin pull requests ni comentarios en GitHub. Subir solo a la rama `ccr-7a4e6d58-c3itnk`.
4. Sin mensajes automáticos a clientes: solo cuando el dueño toca un botón. El recepcionista con IA va después, cuando él diga.
5. "No quiero competir, no quiero regalarla a otros carpinteros, sino que quiero que solamente yo la tenga."
6. Todo cotizador nuevo va dentro del Cotizador, nunca como sección o pestaña aparte.
7. "Siempre quiero que en todo lo que se haga se ponga el despiece." Cada mueble ya viene con su despiece; él lo corrige y guarda.
8. Melamina siempre de 15 mm. Hoja de 2.44 m x 1.22 m.
9. Precio estándar: $1,000 por m² de tablero.
10. Cocinas: módulos de 1 m como máximo. Closets: cada torre de 60 de ancho y 60 de fondo. Cubierta de desayunador: 60 cm de ancho siempre.
11. Tickets de compra van a la categoría Material.
12. Mercado Pago queda oculto.
13. No copiar marca, textos ni imágenes de otra app.
14. Máximo 12 funciones en `app/api/`: nunca agregar un archivo nuevo sin guion bajo ahí (hoy hay exactamente 12).
15. Dinero siempre en centavos (enteros). Las pantallas solo usan la capa `app/src/data/`.
16. Leer `replica/MAPA.md` antes de tocar la app y actualizarlo al agregar algo grande.
17. Un hook pide guardar y subir cualquier cambio antes de terminar cada turno.
18. Avisos del bot de Vercel en el PR #7: leerlos con ReadNotifications y contestar en una línea.
19. "cuando cambies de una pestaña a otra no se borre todo lo que ya llevas."

## 5. Corrections log
| # | Claude did | The user wanted |
|---|---|---|
| 1 | Pedía permiso para cada cosa | Hacer todo sin pedir permiso |
| 2 | Agregó cantos al despiece | "no agreges eso de los cantos mejor solo el despiece" (después sí pidió cantos listos en todos los productos) |
| 3 | Puso cotizadores nuevos en sección aparte con botón «pasar al cotizador» | Todo directo dentro del Cotizador |
| 4 | Repitió ideas ya dichas al proponer mejoras | "no me digas los puntos que ya me has dicho" |
| 5 | «Me pagué» no bajaba dinero del negocio | El retiro sale del negocio como gasto de Nómina |
| 6 | Material de cada obra era un aproximado fijo | Que se pueda editar, con color y detalle |
| 7 | Despiece hacía cambiar de medida a cada rato | Agrupar cortes por medida (todo lo de 25 junto) |
| 8 | Desayunador cotizado como cubo | Cubierta de 60 cm de ancho, largo variable |
| 9 | Boceto de vanity en una sola pieza | Mueble abajo y espejo arriba como estructuras separadas |
| 10 | No había lista de ventas (solo Pedidos) | Pantalla de Ventas |
| 11 | Plan de la semana repetía lo mismo cada semana | Repartir entre semanas sin repetir |
| 12 | Obras mostraba todo el detalle de cada obra hacia abajo | Secciones por etapa, renglones chicos, detalle al tocar |
| 13 | Hizo un paquete nuevo para el contador que ya existía | Mejorar el reporte existente (se corrigió solo) |

## 6. Decisions
| Decision | Why |
|---|---|
| Barra de abajo: Inicio, Balance, Asistente, Deudas, Cotizador, Más | Pidió Cotizador en vez de Inventario |
| Look estilo Apple (fondo claro, tarjetas blancas, modo oscuro opcional) | Pedido del dueño |
| Modo sencillo: Cotizador, Cotizaciones, Obras, Ventas, Clientes, Agenda, Qué comprar | Menos estorbos |
| Obras: renglón chico → vistazo → obra completa | Pedido del dueño |
| Plan de la semana acomoda desde la semana vista hacia adelante (12 semanas) | Que no repita obras |
| Espejos a la medida por cm² en Servicios | Pedido del dueño |

## 7. Changed / rejected
- Nombre «Conta» → «Houselite».
- Inventario en la barra de abajo → Cotizador.
- Paquete CSV nuevo para el contador → mejorar «Reporte para el contador» (ya existía).
- Plan por semana independiente → reparto entre semanas.
- ❌ Compartir la captura de transferencia directo desde WhatsApp a la app (no se hizo, para no romper el compartir de pedidos).
- ❌ Vender o regalar la app a otros carpinteros.

## 8. Data & facts (exact)
- App publicada: https://conta-app-pi.vercel.app
- Repo: `taviof2-glitch/Videos`, rama `ccr-7a4e6d58-c3itnk`, app en `app/`. PR #7 abierto (solo lo usa el bot de Vercel).
- Vercel: proyecto `prj_tqpzUK90334oVCUUmTHUSvD2QTAt`, equipo `team_XJBTmEDSPoN4lS49XMb1d62O`, nombre `conta-app`.
- Último commit de código: `8ea6cfc` (Obras por secciones), publicado y READY.
- Pruebas: 787 unitarias pasan (32 saltadas); flujos e2e 61/61; lint 0 errores.
- Espejo: $0.06 por cm². Puerta: fijo cuando pasa de 1.00 x 2.40 m. Puerta de tambor: 1.5 cm de claro total; cabecera ancho + 1 cm.
- Jornada por defecto del taller: 9 h al día (`hDia`).
- Lectura de fotos: `app/api/ticket.ts`, modelo `claude-sonnet-5-5`, modos `ticket`, `lista`, `pago`.
- Secretos: `[secret removed: re-enter it]` (ninguno se guardó en el chat; viven en Vercel).

## 9. People, terms & names
- **People:** dueño (usuario); su esposa (vende, acceso total).
- **Terms & nicknames:** «Bases» = diseñador de muebles por medidas; «obra» = trabajo en proceso; «raya» = pago semanal; «fiada» = venta a crédito; «retacera» = sobrantes; «bromoso» = amontonado.
- **Names in use:** `replica/MAPA.md`, `replica/PLAN.md`, `app/src/pages/Jobs.tsx`, `Sales.tsx`, `WeekPlan.tsx`, `app/src/data/weekPlan.ts`, `app/src/ui/theme.ts` (`SIMPLE_ROUTES`), `scripts/e2e-flows.mjs`.
- **Comandos:** en `app/`: `npx tsc -b`, `npx vitest run`, `npm run lint`, `npm run build && node scripts/e2e-flows.mjs`.

## 10. Work state
| Item | Status | Version / location | Notes |
|---|---|---|---|
| Seis ayudas (lista de precios, foto de transferencia, raya, modo sencillo, mensajes listos, reporte del contador) | final, publicado | `6aee3ab` | Lectura real con IA sin probar (solo simulada) |
| Pantalla de Ventas | final, publicado | `3babe33`, `/ventas` | — |
| Plan de la semana entre semanas + Ventas en modo sencillo | final, publicado | `611e023` | No visto con obras reales |
| Obras por secciones | final, publicado | `8ea6cfc` | Resumen negro, calendario y Tablero sin cambios |
| Revisión por otro agente (plugin ui-consistency) | no hecha | — | Se ha avisado cada vez |
| Prueba en teléfono real | no hecha | — | Todo se probó a 360 px en navegador |

## 11. Next steps
1. **Next action:** Preguntar al dueño cómo le quedó Obras en su teléfono y si también quiere recoger el resumen negro, el calendario y el Tablero.
2. Que pruebe la lectura real de una lista de precios y de una captura de transferencia; arreglar lo que falle.
3. Atender lo siguiente que pida, publicando sin pedir permiso.

## 12. Open questions ⚠️
- ¿Ya puso `FACTURAPI_KEY` en Vercel? (sí / todavía no)
- Medición con AR: falta probarla en un teléfono real.
- Por confirmar: precio del espejo por defecto, la duda del fondo de 40 cm, la tarifa del fijo de puertas y los extras del espejo.
- Con «no se separa» del plan de la semana, ¿bastó repartir entre semanas o quería otra separación (por etapa o por persona)?

## 13. Re-attach checklist
Nothing to attach. (El código y `replica/MAPA.md` están en el repositorio.)

---
<sub>Audit: 13/13 sections · 19 rules · 13 corrections · 14 data points · secrets removed: none found · generated by active-memory</sub>
