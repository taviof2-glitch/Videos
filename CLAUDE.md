# Videos — proyecto Remotion

Proyecto de vídeos hecho con [Remotion](https://www.remotion.dev) (React + TypeScript).

## Skills de Remotion

Las skills oficiales de Remotion están instaladas en `.claude/skills/` (fuente: `remotion-dev/skills`, versión fijada en `skills-lock.json`).
Úsalas siempre antes de escribir código de Remotion:

- `remotion-best-practices`: punto de entrada para cualquier tarea de Remotion.
- `remotion-create`: crear un vídeo o composición nueva (el proyecto ya está creado: no vuelvas a ejecutar `create-video`).
- `remotion-markup`: animación, timing, secuencias, transiciones, fuentes, audio, imágenes.
- `remotion-studio` / `remotion-render`: previsualizar y renderizar.
- Otras: `remotion-captions`, `remotion-multimedia`, `remotion-interactivity`, `remotion-maps`, `remotion-docs`, `remotion-upgrade`, `remotion-license`, `remotion-saas`.

Actualizar skills: `npx skills update`.

## Skills de Replica

Las 11 skills de [Jakeschincariol/replica-skill](https://github.com/Jakeschincariol/replica-skill) (MIT, commit `77c9436`) están copiadas en `.claude/skills/replica-*`.
Se ejecutan en orden y cada una lee lo que escribió la anterior en la carpeta `replica/`:
`/replica-recon` → `/replica-architect` → `/replica-design` → `/replica-build` → `/replica-backend` → `/replica-test` → `/replica-diff` → `/replica-entrepreneur` → `/replica-brand` → `/replica-launch` → `/replica-deploy`.
Las herramientas Python necesitan Python 3.8+ (sin dependencias). Para actualizar: volver a clonar el repo y copiar `replica-*` encima.

## Skills de Emil Kowalski

Las 20 skills de [emilkowalski/skills](https://github.com/emilkowalski/skills) (MIT, commit `64eb3de`) están copiadas en `.claude/skills/` (animación, `mobile-native`, `emil-design-eng`, `apple-design`, etc.; `/ask-emil` ayuda a elegir). La licencia está en `.claude/skills/EMILKOWALSKI-LICENSE`. Para actualizar: volver a clonar el repo y copiar `skills/*` encima.

**Antes de tocar la app, lee `replica/MAPA.md`**: mapa corto de módulos, cómo publicar, secretos y preferencias del dueño (ahorra explorar el código). Actualízalo al agregar algo grande.

## App del negocio: Houselite (antes «Conta»; clon de Treinta + presupuestos, uso interno)

Vive en `app/` (Vite + React + TypeScript + Dexie, PWA, local-first). Plan y estado en `replica/PLAN.md`; qué construir en `replica/recon.md` y `replica/features.csv`; diseño técnico en `replica/architecture.md`; cotizaciones basadas en la app de presupuestos de referencia (`replica/reference-presupuestos.md`).

- `cd app && npm run dev`: servidor de desarrollo. `npm test`: pruebas (Vitest). `npm run build`: compilar. `npm run lint`: oxlint.
- `cd app && npm run build:artifact`: genera `app/dist-artifact/conta.html` (toda la app en un archivo, sin service worker y con rutas en memoria) para publicarla como página privada en claude.ai y probarla desde el teléfono. Allí las descargas pasan por la capacidad `downloads` (`app/src/ui/share.ts`). Los datos viven en el navegador de quien la abre, no en el repositorio.
- `cd app && npm run build:catalog`: genera `app/dist-artifact/catalogo.html`, la página pública del catálogo (aparte de la app, ver `replica/PLAN.md`, T12). Se publica como página en claude.ai con las capacidades `artifact` y `user`.
- Dinero siempre en centavos (enteros). Pantallas solo usan la capa `app/src/data/`. No copiar marca, textos ni imágenes de Treinta.

## Comandos (Remotion, raíz)

- `npm run dev`: abre Remotion Studio.
- `npm run render -- <CompositionId> out/video.mp4`: renderiza un vídeo (la salida va a `out/`, ignorada por git).
- `npm run lint`: ESLint + `tsc`.
- `npm run upgrade`: actualiza los paquetes de Remotion (mantén todas las versiones `remotion`/`@remotion/*` iguales).

## Estructura

- `src/index.ts`: registra la raíz (`registerRoot`).
- `src/Root.tsx`: lista las composiciones.
- `src/Composition.tsx`: composición de ejemplo `MyComp` (1280x720, 30 fps).
- `public/`: assets estáticos (usar con `staticFile()`).
- `remotion.config.ts`: configuración de la CLI.

## Sesiones en la nube de Claude Code

Si la descarga del navegador headless falla (`remotion.media` no accesible), usa el Chromium preinstalado:
`npx remotion render <id> out/video.mp4 --browser-executable=/opt/pw-browsers/chromium`

## ECC (Everything Claude Code)

El plugin `ecc@ecc` (v2.2.3, marketplace `affaan-m/ECC`) está habilitado a nivel de proyecto en `.claude/settings.json`.
Se instaló con `npx ecc-universal@2.2.3 setup --mode claude-plugin --scope project --hooks standard --yes`.
Vuelve a ejecutar ese comando para actualizar; `npx ecc-universal@2.2.3 doctor` para diagnosticar.

## Skills de Emil Kowalski

Las 20 skills de [emilkowalski/skills](https://github.com/emilkowalski/skills) (animación, gestos, pulido de UI) están en `.claude/skills/` y fijadas en `skills-lock.json`.
Se instalaron con `npx -y skills add emilkowalski/skills --agent claude-code`. Actualizar: `npx skills update`.

## Skill Impeccable

La skill `impeccable` de [pbakaus/impeccable](https://github.com/pbakaus/impeccable) (diseño y pulido de interfaces: jerarquía, tipografía, color, motion, accesibilidad, design systems) está en `.claude/skills/impeccable` y fijada en `skills-lock.json`.
Se instaló con `npx -y skills add pbakaus/impeccable --agent claude-code`. Actualizar: `npx skills update`.

<!-- post-compact-recovery-start -->
## Session Recovery (auto-generated by context-recovery hook)

**Branch:** ccr-7a4e6d58-c3itnk

**Recent commits:**
- a3152d6 Mapa al día: migraciones 0020 y 0021 aplicadas y funciones con IA limitadas al negocio
- 3cd8443 Revisión completa de Houselite: 261 hallazgos atendidos, un solo diseño en toda la app y datos más seguros entre teléfonos
- 2ca1950 Actualiza el bloque de recuperación de sesión en CLAUDE.md
- cf90efa La entrega de cada cotización se pone sola según las horas de trabajo que hay en el taller
- 7d754b5 Cotizador de anuncios y logos con luz LED dentro del Cotizador: placa con luz, letras 3D, halo, caja de luz y neón

**In-progress files (48):**
- CLAUDE.md
- app/api/_tools.ts
- app/api/assistant.ts
- app/scripts/build-artifact.mjs
- app/src/data/actions.test.ts
- app/src/data/actions.ts
- app/src/data/assistant.test.ts
- app/src/data/assistant.ts
- app/src/data/assistantMore.ts
- app/src/data/bases.ts
- app/src/data/cutOptimizer.test.ts
- app/src/data/cutOptimizer.ts
- app/src/data/cutlist.ts
- app/src/data/front.test.ts
- app/src/data/front.ts
- app/src/data/kitchen.ts
- app/src/data/kitchen3d.ts
- app/src/data/photoCatalog.ts
- app/src/data/priceLearning.ts
- app/src/data/quoter.ts
- app/src/data/standards.ts
- app/src/data/tablero.test.ts
- app/src/data/taller.test.ts
- app/src/data/types.ts
- app/src/data/workshop.ts
- app/src/pages/Assistant.tsx
- app/src/pages/Quoter.tsx
- app/src/pages/Shop.tsx
- app/src/pages/WorkMode.tsx
- app/src/sync/assistant.ts
- app/src/ui/PhotoQuote.tsx
- app/src/ui/WorkCuts.tsx
- app/src/ui/quoterDraft.ts
- app/vite.config.ts
- app/scripts/e2e-cotizador.mjs
- app/src/data/carpentry.test.ts
- [truncated — 12 more files]

**Project reminders:**
- Verify the file content before claiming an edit is done
- Run tests before declaring task complete
- Re-read CLAUDE.md if you're unsure of project conventions

**Hook generated:** 2026-12-22 22:12:53 UTC
<!-- post-compact-recovery-end -->
