# Feature Specification: CI de escritorio y verificación de actualizaciones sin falsos fallos

**Feature Branch**: `main`

**Created**: 2026-12-20

**Status**: Implemented

**Input**: User description: "Revisar por qué falla el job de CI en GitHub. HttpMotion es un proyecto solo para escritorio, no para web."

**Traceability**: Every `FR-*` MUST map to at least one `AC-*`, one task in `tasks.md`, and
one automated test. Use stable IDs: `FR-001`, `AC-001`, `SC-001`.

## Contexto y diagnóstico

- **Producto**: HttpMotion es una aplicación de **escritorio** (Electron + API local + web como
  interfaz empaquetada). `apps/web` es el renderer que se copia dentro de la app de escritorio y
  se sirve en `127.0.0.1`; no es una web pública ni se despliega en ningún alojamiento.
- **Workflow que corre en `push` a `main`**: `.github/workflows/ci.yml`. Sus pasos son
  `Rush install`, `Rush build`, `Verify updates` (solo en push a `main`), `Rush test` y
  `Rush lint`, en `ubuntu-latest`. El workflow `Installers` solo corre manual o por tag `v*`.
- **Fallo conocido de partida**: `Verify updates` ejecuta
  `apps/desktop/scripts/verify-update.mjs`, que compara
  `updates/latest.json.commit === GITHUB_SHA`. `rushx pack-update` escribe como `commit` el
  `HEAD` que existe **antes** de crear el commit que incluye `updates/`; el commit nuevo tiene
  otro `SHA`. Por eso el paso falla siempre en el push que sube `updates/` regenerado, aunque
  la compilación sea correcta. Es la limitación anotada en la spec 006.
- **Qué NO es la causa**: no hay ningún job de despliegue web, Pages, Vercel, Netlify ni
  servidor público en los workflows; el fallo no se arregla con cambios de la interfaz web ni
  añadiendo hosting. El CI debe seguir siendo de escritorio: validar compilación, pruebas,
  lint y coherencia de la actualización precompilada de la app.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - El push a main pasa la verificación de actualizaciones (Priority: P1)

Como persona que mantiene el repositorio, quiero que el paso `Verify updates` de CI compruebe de
forma fiable que `updates/` corresponde al código que se acaba de compilar, sin exigir que el
manifiesto contenga el `SHA` del commit que lo añade, para que el push a `main` quede en verde y
siga bloqueando una actualización olvidada o desactualizada.

**Why this priority**: Es la causa del job fallido y bloquea la integración continua de toda la
app de escritorio.

**Independent Test**: Se puede probar ejecutando `rush build`, `rushx pack-update` y
`rushx verify-update` en local, haciendo un commit con `updates/` y comprobando que la
verificación acepta el commit anterior (padre/ancestro) si los archivos coinciden con la
compilación actual; y que falla si se cambia un archivo de `updates/files/**` o si el commit
del manifiesto no es actual ni ancestro.

**Acceptance Scenarios**:

1. **AC-001** — **Given** `updates/latest.json` con un `commit` de 40 hex que es igual a `GITHUB_SHA` o a un commit ancestro de `GITHUB_SHA` (por ejemplo el padre con el que se generó `updates/`), **When** CI ejecuta `Verify updates`, **Then** la verificación del commit se acepta; si el `commit` no es válido, no existe en el historial o no es ancestro del commit actual, la verificación falla.
2. **AC-002** — **Given** el checkout de CI con `Rush build` ya ejecutado (que genera `api.cjs`, `web/` y `build-info.json` en `apps/desktop`), **When** se ejecuta `Verify updates`, **Then** compara `updates/files/main.cjs`, `preload.cjs`, `updater-lib.cjs`, `api.cjs` y `web/**` byte a byte con la salida recién compilada de `apps/desktop`; si falta un archivo, sobra un archivo o un hash/tamaño no coincide, falla; para `updates/files/build-info.json` solo exige que sea JSON válido y que su `version` coincida con `apps/desktop/package.json`, sin comparar `commit`, `builtAt` ni el hash del archivo.
3. **AC-003** — **Given** cualquier fallo de la verificación (manifiesto ausente o inválido, `commit` no aceptado, archivo faltante, sobrante o distinto, o `build-info.json` con versión distinta), **When** termina `Verify updates`, **Then** el paso sale con código distinto de cero y muestra exactamente `La carpeta updates/ no corresponde al commit actual. Ejecuta "rushx pack-update" en apps/desktop y sube los cambios.`; si todo coincide, sale con código 0 y muestra `updates/ corresponde a la compilación actual y sus hashes son válidos.`
4. **AC-004** — **Given** el repositorio en `main` después de implementar este spec, **When** se hace push a `main`, **Then** el workflow `CI` ejecuta `Rush install`, `Rush build`, `Verify updates`, `Rush test` y `Rush lint` y todos los pasos terminan en verde; el checkout usa historial completo (`fetch-depth: 0`) para poder comprobar la ancestría.

---

### User Story 2 - CI enfocado en la app de escritorio (Priority: P2)

Como persona que mantiene el repositorio, quiero que los workflows validen y entreguen solo la
app de escritorio, sin pasos de despliegue web, secretos ni publicación de la web como sitio,
para que la integración continua refleje que HttpMotion es un producto de escritorio.

**Why this priority**: El pedido aclara que el proyecto es solo para escritorio; el CI no debe
tratar `apps/web` como una web pública ni depender de hosting.

**Independent Test**: Se puede probar revisando los workflows de `.github/workflows/`: no hay
acciones ni pasos de despliegue/publicación web, no hay secretos, y `Rush build` incluye la
preparación del escritorio y las pruebas del renderer empaquetado.

**Acceptance Scenarios**:

1. **AC-005** — **Given** los workflows `.github/workflows/ci.yml` e
   `.github/workflows/installers.yml`, **When** se revisan sus acciones y pasos, **Then** no
   existe ningún despliegue ni publicación web (GitHub Pages, Vercel, Netlify, servidor web
   público, `gh-pages`, artefacto de sitio web), no se usan secretos (`secrets.*`), no se hace
   `git push` ni release de GitHub, y el único artefacto publicado es el de instaladores de
   escritorio del workflow `Installers`.
2. **AC-006** — **Given** el monorepo con `apps/web` como renderer de Electron, **When** corre
   el workflow `CI`, **Then** `Rush build` compila shared, API, web y escritorio (incluido
   `apps/desktop/scripts/prepare.mjs` con `api.cjs`, `web/` y `build-info.json`), `Rush test` y
   `Rush lint` cubren todos los proyectos y `Verify updates` comprueba los artefactos de
   escritorio; el workflow no arranca servidores web públicos ni exige una URL de producción.

---

### User Story 3 - Verificación local y mensajes claros (Priority: P3)

Como persona que desarrolla en local, quiero que `rushx verify-update` aplique las mismas
reglas que CI usando `HEAD` cuando no hay `GITHUB_SHA`, y que las pruebas automáticas cubran los
casos de ancestría y contenido, para detectar un olvido de `pack-update` antes de subir.

**Why this priority**: Evita sorpresas en el push y documenta el contrato corregido frente al
texto original de la spec 006.

**Independent Test**: Se puede probar con `rushx verify-update` en un checkout local y con
pruebas que simulan manifiestos, commits aceptados/rechazados y archivos de compilación
modificados.

**Acceptance Scenarios**:

1. **AC-007** — **Given** un checkout local sin variable `GITHUB_SHA`, **When** se ejecuta `rushx verify-update` desde `apps/desktop`, **Then** usa `git rev-parse HEAD` como commit esperado, acepta un manifiesto cuyo `commit` es `HEAD` o un ancestro de `HEAD` con archivos coherentes con la compilación local, y falla con el mensaje de AC-003 si no corresponde.
2. **AC-008** — **Given** la implementación del spec, **When** se ejecutan las pruebas, **Then** existe una prueba `[AC-XXX]` en `apps/api/test/verify-update.test.ts` (o en el proyecto que aloje la lógica pura) para cada regla de AC-001, AC-002 y AC-003 sin necesitar red ni remoto de GitHub; `rush build`, `rush test` y `rush lint` pasan sin dependencias nuevas y los contratos de la spec 006 y `docs/flujo-implementacion.md` quedan actualizados con la regla corregida de ancestría y contenido.

---

## Edge Cases

- El commit del manifiesto es el padre del commit actual: se acepta si el padre es ancestro y los archivos coinciden.
- El commit del manifiesto es un ancestro más antiguo que el padre: se acepta si es ancestro y los archivos de `updates/files/**` siguen coincidiendo con la compilación actual; si el código cambió y no se ejecutó `pack-update`, la comparación de archivos falla.
- El manifiesto tiene un `commit` con formato inválido, inexistente en el clon o de otra rama no fusionada: se rechaza.
- El clon de CI tiene historial superficial (`fetch-depth: 1` o `2`) y el commit del manifiesto no está disponible: la ancestría no se puede comprobar y falla; por eso el contrato exige `fetch-depth: 0`.
- `updates/files/build-info.json` tiene el `commit` del padre y un `builtAt` anterior, mientras la compilación nueva tiene otro `commit`/`builtAt`: se acepta si `version` coincide; solo falla si no es JSON válido o la versión no coincide.
- `updates/files/web/` tiene un archivo de más (asset viejo) o le falta uno (fuente, icono o HTML): falla.
- `updates/files/` tiene un archivo que no está en el manifiesto o el manifiesto lista un archivo que no existe: falla.
- `updates/latest.json` no existe o no es JSON válido: falla con el mensaje de AC-003.
- `rush build` no se ejecutó antes de `verify-update` (faltan `apps/desktop/api.cjs` o `web/`): falla; el orden del workflow debe ser `Rush build` y después `Verify updates`.
- El push es a `main` con varios commits juntos: el manifiesto generado antes del último commit sigue siendo ancestro; si los archivos de la compilación cambiaron y no se regeneró `updates/`, falla y obliga a ejecutar `pack-update`.
- Un pull request: `ci.yml` sigue ejecutando build, test y lint; `Verify updates` se mantiene solo en push a `main` como hoy, salvo decisión contraria documentada.
- El workflow `Installers` sigue funcionando igual: no se toca su lógica de tag, matriz Windows/Linux ni publicación del artefacto de instaladores.
- Error de red o falta de `git` en el entorno: `verify-update` falla con el mensaje de AC-003 sin tocar `updates/` ni la compilación.
- El proyecto no debe añadir ningún paso de despliegue web, hosting, dominio, CDN ni credenciales de publicación.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: `verify-update` MUST aceptar un manifiesto cuyo `commit` sea `GITHUB_SHA` (o `HEAD` en local) o un ancestro alcanzable de ese commit, usando historial completo de Git; MUST rechazar un `commit` inválido, inexistente o no ancestro.
- **FR-002**: `verify-update` MUST comparar los archivos de runtime de `updates/files/**` (`main.cjs`, `preload.cjs`, `updater-lib.cjs`, `api.cjs` y `web/**`) con la salida recién construida en `apps/desktop`, y MUST comprobar que el manifiesto lista exactamente los archivos presentes; para `build-info.json` MUST exigir solo JSON válido y `version` igual a `apps/desktop/package.json`.
- **FR-003**: Ante cualquier fallo de verificación, el comando MUST salir con código distinto de cero, MUST mostrar el mensaje `La carpeta updates/ no corresponde al commit actual. Ejecuta "rushx pack-update" en apps/desktop y sube los cambios.` y MUST NOT modificar archivos; en éxito MUST salir con 0 y mostrar `updates/ corresponde a la compilación actual y sus hashes son válidos.`
- **FR-004**: El workflow `.github/workflows/ci.yml` MUST usar `fetch-depth: 0`, MUST ejecutar `Verify updates` después de `Rush build` en push a `main`, y MUST mantener `Rush install`, `Rush build`, `Rush test` y `Rush lint` como puertas del proyecto.
- **FR-005**: Los workflows MUST ser de escritorio: MUST NOT incluir despliegue/publicación web, hosting, `secrets.*`, `git push` ni release de GitHub; `Installers` sigue siendo el único que publica un artefacto (instaladores de escritorio).
- **FR-006**: `rushx verify-update` en local MUST usar `git rev-parse HEAD` cuando no exista `GITHUB_SHA` y aplicar las mismas reglas que en CI.
- **FR-007**: La lógica de verificación MUST ser testeable sin red ni remoto (funciones puras o librería en `apps/desktop/scripts/verify-update-lib.mjs`), con pruebas en `apps/api/test/verify-update.test.ts` que cubran AC-001, AC-002 y AC-003 y sigan pasando las pruebas existentes.
- **FR-008**: Al implementar, se MUST actualizar `specs/006-app-updates/spec.md` (AC-013 y lo necesario de su contrato de verificación) y `docs/flujo-implementacion.md` para reemplazar la regla imposible `commit === GITHUB_SHA` por la regla de ancestro + coincidencia con la compilación actual; NO se MUST añadir dependencias nuevas.

### Interface Contracts *(mandatory)*

#### Domain (`packages/shared`)

- Sin cambios en tipos de dominio, `HttpMethod`, `UpdateManifest` ni funciones del actualizador.
- `UpdateManifest.commit` sigue siendo el SHA de 40 hex con el que se generó `updates/`; la
  corrección es de verificación, no del formato del manifiesto.

#### Verificación (`apps/desktop`)

- Librería nueva `apps/desktop/scripts/verify-update-lib.mjs` con funciones puras/inyectables
  (sin red ni Git obligatorio dentro de las funciones de comparación):
  - `isAcceptedCommit({ manifestCommit, expectedCommit, isAncestor })`: acepta si
    `manifestCommit === expectedCommit` o si `isAncestor(manifestCommit, expectedCommit)` es
    verdadero; valida formato 40 hex.
  - `compareRuntimeArtifacts({ updatesFilesDir, desktopBuildDir, desktopDir, version })`:
    - exige `main.cjs`, `preload.cjs`, `updater-lib.cjs`, `api.cjs` y `web/**` idénticos byte a byte entre
      `updates/files` y la salida de `apps/desktop`;
    - exige que el conjunto de archivos de `web/**` sea exactamente igual en ambos lados
      (mismos nombres relativos, sin faltantes ni sobrantes);
    - valida `build-info.json` (JSON con `version === version` de
      `apps/desktop/package.json`) y permite diferencias de `commit`, `builtAt` y hash;
    - devuelve una lista de problemas (vacía si todo coincide).
  - `compareManifestWithFiles({ manifest, filesDir })`: exige que cada `file.path` del
    manifiesto exista y tenga `size` y `sha256` correctos, y que no haya archivos de runtime en
    `filesDir` fuera del manifiesto.
  - `VERIFICATION_ERROR_MESSAGE` y `VERIFICATION_OK_MESSAGE` con los textos exactos de FR-003.
- CLI `apps/desktop/scripts/verify-update.mjs`:
  - determina `expectedCommit` de `process.env.GITHUB_SHA` si existe; si no, de
    `git rev-parse HEAD`;
  - determina ancestría con `git merge-base --is-ancestor <manifestCommit> <expectedCommit>` en
    la raíz del repositorio; código 0 = ancestro, 1 = no ancestro, otro = error;
  - comprueba primero el manifiesto y el commit, luego `updates/files` contra el manifiesto y la
    compilación de `apps/desktop`; cualquier problema imprime el mensaje de error y sale con 1;
  - éxito: imprime el mensaje de éxito y sale con 0; no escribe archivos.
  - `package.json` conserva `"verify-update": "node scripts/verify-update.mjs"`.

#### CI (`.github/workflows/ci.yml`)

- `actions/checkout@v4` con `fetch-depth: 0`.
- Pasos: `Rush install`, `Rush build` (`--verbose`), `Verify updates` (solo
  `github.event_name == 'push' && github.ref == 'refs/heads/main'`, `working-directory:
  apps/desktop`, `run: node scripts/verify-update.mjs`), `Rush test` y `Rush lint`.
- Sin `secrets.*`, sin acciones de despliegue web, sin `git push`, sin `gh release`; sin
  cambiar el workflow `Installers`.

#### Documentación y contratos

- `specs/006-app-updates/spec.md`: AC-013, FR-004/FR-013 y la tabla de trazabilidad se
  actualizan para indicar que CI acepta `commit === GITHUB_SHA` o un ancestro y exige
  coincidencia con la compilación actual (con `fetch-depth: 0`); el mensaje de error no cambia.
- `docs/flujo-implementacion.md` sección 3.2: reemplazar «CI en `main` valida que
  `latest.json.commit === GITHUB_SHA`» por la regla nueva (ancestro + archivos coincidentes) y
  explicar que `pack-update` se ejecuta antes del commit.
- `README.md`: si menciona el flujo de actualizaciones/CI, alinear la frase con la regla nueva.

#### HTTP (`apps/api`) y Persistence

- Sin cambios en endpoints ni en `store.json`/`ai-config.json`.

#### UI (`apps/web`) y Desktop (`apps/desktop`)

- Sin cambios de interfaz, de componentes, de `main.cjs`, de `preload.cjs` ni de los
  instaladores; `apps/web` sigue siendo el renderer empaquetado dentro de Electron, no un sitio
  web desplegable.

### Key Entities

- **Commit esperado**: `GITHUB_SHA` en CI o `HEAD` en local; punto de referencia para aceptar
  el `commit` del manifiesto si es igual o ancestro.
- **Commit del manifiesto**: SHA de 40 hex guardado en `updates/latest.json` al ejecutar
  `rushx pack-update`, normalmente el `HEAD` anterior al commit que incluye `updates/`.
- **Artefactos de runtime**: `main.cjs`, `preload.cjs`, `updater-lib.cjs`, `api.cjs`, `web/**` y `build-info.json`
  que viajan en `updates/files/` y se comparan con la compilación de `apps/desktop`.
- **Verificación de actualización**: paso de CI/local que acepta o rechaza `updates/` y produce
  el mensaje de error o éxito definido.

### Non-Goals *(mandatory)*

- Desplegar la web, publicar una web pública, configurar dominios, CDN, Pages, Vercel, Netlify
  o cualquier hosting.
- Añadir secretos, releases de GitHub, publicación de instaladores o `git push` en CI.
- Cambiar la app de escritorio, su interfaz, el formato de `updates/latest.json`, la descarga de
  actualizaciones de la spec 006 o el flujo de instaladores de la spec 008.
- Añadir dependencias, librerías de CI o servicios externos.
- Hacer que `Verify updates` corra en pull requests o en tags; se mantiene solo en push a `main`
  como hoy.
- Reescribir el historial de Git o forzar push.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: El push a `main` con `updates/` actualizado pasa `CI` completo (install, build,
  verify updates, test, lint) sin modificar el `commit` del manifiesto a mano.
- **SC-002**: Un `updates/` desactualizado (archivo distinto, faltante o sobrante), un manifiesto
  ausente/inválido o un `commit` no ancestro provocan fallo con el mensaje exacto de AC-003.
- **SC-003**: El 100 % de los casos de ancestría y comparación de artefactos tiene prueba
  automatizada sin red; las tres puertas (`rush build`, `rush test`, `rush lint`) siguen en
  verde sin dependencias nuevas.
- **SC-004**: Los workflows no contienen despliegue web, secretos ni publicación de la web; la
  única entrega publicada es el artefacto de instaladores de escritorio.
- **SC-005**: `rushx verify-update` local pasa en un checkout actualizado y falla si falta
  ejecutar `pack-update` tras cambiar código de runtime.

### Traceability

| Requirement | Acceptance criteria | Test |
| ----------- | ------------------- | ---- |
| FR-001 | AC-001, AC-004 | `[AC-001] acepta commit actual o ancestro y rechaza otros` |
| FR-002 | AC-002 | `[AC-002] compara archivos con la compilacion actual` |
| FR-003 | AC-003 | `[AC-003] mensaje exacto y codigo de salida` |
| FR-004 | AC-004 | `[AC-004] workflow usa historial completo y orden correcto` |
| FR-005 | AC-005, AC-006 | `[AC-005] workflows solo de escritorio sin despliegue web` |
| FR-006 | AC-007 | `[AC-007] verificacion local usa HEAD` |
| FR-007 | AC-008 | `[AC-008] pruebas y contratos actualizados` |
| FR-008 | AC-008 | `[AC-008] pruebas y contratos actualizados` |

## Assumptions

- El fallo actual del job `CI` es el paso `Verify updates` por la comparación imposible
  `manifest.commit === GITHUB_SHA`; si los logs del run muestran otro paso fallido, la
  implementación debe corregirlo también y dejar constancia en `tasks.md`.
- `updates/` se sigue generando con `rushx pack-update` antes de crear el commit y se versiona
  en el mismo commit que el código, como dice la spec 006; solo cambia la regla de validación
  en CI y en local.
- La comparación byte a byte es viable porque `rush build` y `pack-update` producen los mismos
  archivos de runtime en el mismo commit; `build-info.json` es el único archivo con marca de
  tiempo (`builtAt`) y `commit` variables, por eso solo se valida su versión.
- `git` está disponible en el runner `ubuntu-latest` y en el entorno local; el clon de CI usa
  historial completo porque el repositorio es pequeño.
- No hay acceso desde este entorno a los logs privados de GitHub Actions; la implementación
  debe verificar el resultado real en el siguiente push a `main` o ejecución manual.
- Las pruebas nuevas viven en `apps/api/test/verify-update.test.ts` porque el proyecto de
  escritorio no tiene Vitest propio; importan la librería `.mjs` de `apps/desktop/scripts` con
  directorios temporales, igual que las pruebas de instaladores.
- El proyecto sigue siendo exclusivamente de escritorio: `apps/web` no se despliega ni se
  publica como sitio; solo se empaqueta dentro de Electron y se sirve localmente desde el API.
