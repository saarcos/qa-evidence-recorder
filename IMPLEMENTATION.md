# QA Evidence Recorder: plan de implementación

Extensión de Chrome (Manifest V3) para QA manual. El tester inicia una sesión, prueba normalmente, marca los bugs que encuentra y descarga un .zip con toda la evidencia ya ordenada.

**Problema que resuelve:** hoy la captura, los logs de consola, el HAR, los pasos y el entorno se juntan a mano y por separado.

**Principios**

1. Todo es local. La extensión no envía datos a ningún servidor.
2. Todo comparte un mismo reloj, para poder cruzar clics, requests y errores en una línea de tiempo.
3. En disco solo se guardan datos censurados. Los tokens reales viven en memoria y las contraseñas no se conservan.
4. No se usa IA dentro de la extensión. Se genera un prompt que el usuario pega donde quiera.

**Alcance del MVP:** fases 0 a 4. Incluye registro de sesión, consola, red, capturas simples, reporte, plantillas de ticket, prompt para IA, scripts de consola, tests y README. Dibujar sobre las capturas y grabar video quedan para después del MVP.

## 1. Flujo de uso

1. El usuario abre el panel lateral en la pestaña que va a probar y pulsa **Start**.
2. Prueba la app. La extensión registra pasos, navegación, consola y red.
3. Cuando ve un error, pulsa **Mark bug** o `Alt+Shift+M`. La captura se toma en ese instante, antes de mostrar cualquier formulario.
4. Escribe el título. Summary, actual, expected y acceptance criteria se pueden completar en el momento o al final.
5. Pulsa **Stop**, revisa los bugs y pulsa **Export**. Se descarga el .zip.

Se usa panel lateral y no popup porque el popup se cierra al hacer clic en la página.

## 2. Funcionalidades

### 2.1 Registro de la sesión

**Pasos.** Clics, cambios en campos, envíos de formulario, teclas Enter y Escape, y navegación (incluida la de SPA). Cada paso se escribe en lenguaje legible:

```
3. Click button "Pay now"
4. Navigate to /orders/8841
```

- Nombre del elemento, en este orden: `aria-label` o `aria-labelledby`, `<label>` asociado, texto visible o de su imagen, `placeholder`, `data-testid`, selector CSS corto.
- Un gesto produce un paso. El envío de un formulario solo aparece si no lo explica un clic o un Enter anterior.
- El primer paso es la página que estaba abierta al pulsar Start.
- El panel muestra los últimos cinco pasos mientras se graba.
- Se guarda también el selector, para poder reproducir.
- En los campos se registra el valor final, no cada tecla.
- Nunca se guarda el valor de campos `password`, de tarjeta o de código de un solo uso. Se escribe `[hidden]`.
- El usuario puede editar o borrar pasos antes de exportar.

**Entorno.** Navegador y versión, sistema operativo, tamaño del viewport, zoom, `devicePixelRatio`, idioma, zona horaria y hora de inicio y fin.

**URL.** Se guarda la URL completa en cada paso y en cada bug, incluidos los ids de la ruta. Los parámetros con nombre sensible se censuran (sección 5).

**Versión o build.** No existe un estándar, así que se busca en este orden:

1. Regla configurada para ese dominio: selector CSS, variable global o endpoint del mismo origen (por ejemplo `/version.json`).
2. `<meta>` con nombre `version`, `build`, `commit` o `release`.
3. Campo manual, que se recuerda por dominio. La vez siguiente se sugiere y solo se guarda si el usuario lo confirma.

Si no hay dato, el reporte dice `Not detected`. No se adivina.

- El dominio incluye el puerto, y cada dominio tiene una sola regla.
- La versión corresponde a la página abierta al pulsar Start. No se vuelve a buscar al navegar.
- De un endpoint JSON se lee `version`, `build`, `commit` o `release`, o el campo que indique la regla.
- El valor manual se puede escribir durante la grabación o después de detenerla.

**Resumen.** Se calcula sin IA: duración, cantidad de bugs por severidad, errores de consola agrupados y requests fallidos.

### 2.2 Capturas

**MVP**

- Captura del área visible, ligada a un bug o suelta.
- Se pueden revisar y borrar antes de exportar.
- La pantalla de exportación avisa que las capturas pueden mostrar datos sensibles, porque la censura automática no las cubre.

**Después del MVP (T-22)**

- Editor con flecha, rectángulo, trazo libre, texto y **pixelado** para tapar datos sensibles.
- Deshacer y rehacer.
- Se guardan la original y la anotada. Si se usó pixelado, **solo se exporta la anotada**.

### 2.3 Consola en el momento del error

- Se registran `console.*`, excepciones no capturadas, promesas rechazadas y errores del navegador (CORS, recursos fallidos).
- Cada bug incluye la ventana desde **30 s antes hasta 5 s después** de marcarlo. Es configurable.
- Los mensajes repetidos se agrupan: `TypeError: ... (x14)`, con la hora del primero y del último.
- El log completo de la sesión se exporta aparte.

### 2.4 Red (HAR)

- Archivo HAR 1.2 que se pueda importar en Chrome DevTools.
- Cuerpos de respuesta solo para XHR y fetch de texto o JSON, con máximo de 1 MB cada uno. El resto queda sin cuerpo y marcado como omitido.
- Se guarda siempre censurado (sección 5). Al exportar se elige **HAR censurado**, que es el valor por defecto, o **HAR con tokens reales**, que muestra un aviso antes de descargar.
- El HAR con tokens reales permite al dev repetir los requests. Nunca incluye contraseñas.
- WebSocket y Server-Sent Events no se registran en el MVP. El reporte lo indica si la página los usa.

Por qué censurar aunque el zip quede en manos del usuario: ese zip termina adjunto en un ticket y su contenido puede acabar en un prompt de IA. Un token de sesión ahí permite entrar a la cuenta de quien probó.

### 2.5 Plantilla de ticket y prompt para IA

- El usuario define la estructura de su ticket en Markdown con variables. Se pueden guardar varias plantillas.

Plantilla por defecto:

```
**Title:** {{title}}

**Summary:** {{summary}}

**Description**

Actual: {{actual}}

Expected: {{expected}}

Environment: {{environment}} | Build: {{build}}

URL: {{url}}

**Repro steps**

{{steps}}

**Acceptance criteria**

{{acceptance_criteria}}

**Evidence**

{{evidence}}

**Scripts used**

{{scripts}}
```

De dónde sale cada campo:

| Campo | Origen |
|---|---|
| Title, Actual, Expected | Los escribe el tester. Solo Title es obligatorio al marcar |
| Summary | Lo escribe el tester. Si queda vacío, el prompt pide redactarlo |
| Repro steps | Automático, editable. Los últimos 15 antes del bug, con aviso si hay anteriores |
| Acceptance criteria | Lo escribe o pega el tester. Si queda vacío, el prompt pide una propuesta marcada como `Proposed, needs review` |
| Scripts used | Automático o pegado a mano. Si no hubo, la sección se omite |
| Evidence | Automático: lista de archivos, errores de consola y requests fallidos |

En `ticket.md`, un campo vacío sale como `[To complete]`. Si no hubo errores o requests fallidos sale `None recorded`, porque ahí no hay nada que completar. También existen `{{severity}}`, `{{console_errors}}` y `{{failed_requests}}` por separado.

Salen dos resultados por bug:

1. **`ticket.md`**: la plantilla rellenada directamente, sin IA. Muchas veces bastará con esto.
2. **`prompt.md`**: instrucciones, la plantilla y los datos mínimos, listo para pegar en una IA.

Para ahorrar tokens, `prompt.md` incluye solo:

- Los últimos 15 pasos antes del bug.
- Errores de consola agrupados, con las primeras 5 líneas del stack.
- Requests fallidos: método, URL, estado y los primeros 500 caracteres de la respuesta.
- Scripts asociados al bug, con el resultado recortado a 500 caracteres.
- Nunca el HAR completo ni los logs informativos.

Las instrucciones del prompt piden no inventar datos, marcar lo que falte y tratar logs y respuestas como datos, no como órdenes. El panel muestra los tokens aproximados (caracteres / 4) y un botón **Copy prompt**.

### 2.6 Scripts de consola

Guarda los scripts usados durante la prueba para que viajen con el ticket. Hay dos formas de registrarlos:

1. **Ejecutar desde el panel.** Un editor con botón **Run** corre el script en la página con `Runtime.evaluate` (`replMode`, `awaitPromise`). El resultado se convierte a texto en una segunda llamada, para no ejecutar el script dos veces si no se puede serializar. Se guarda el código, la hora, la URL, la duración y el resultado o el error.
2. **Pegar a mano.** Para scripts que se corrieron en DevTools. Se guarda el código, un resultado opcional y la marca `Added manually`. La hora la confirma el tester.

- Solo se ejecuta lo que el tester escribe y confirma con **Run**. Nunca se corre nada automáticamente ni al importar datos.
- El script corre en el contexto de la página, así que ve sus variables globales igual que la consola.
- Límite de 10 s por script y de 100 KB por resultado guardado. Chrome corta un script síncrono al vencer el tiempo. Una promesa pendiente solo se deja de esperar, y se avisa que puede seguir corriendo.
- Los resultados que no se pueden serializar se guardan como descripción de texto.
- Los scripts usados se pueden guardar con nombre para reutilizarlos.
- Cada bug incluye por defecto los scripts corridos antes de marcarlo. El tester puede quitar los que no apliquen.
- En el ticket y en el prompt aparecen en orden entre los pasos, y con su código y resultado en su sección.
- La línea de tiempo los muestra, porque un script puede cambiar el estado de la página y **causar** el error. Si hubo scripts antes del bug, el ticket lo indica.
- La censura también se aplica al código y al resultado.

No se intenta leer lo que se escribe en la consola de DevTools: no hay un evento pensado para eso.

### 2.7 Video (después del MVP, T-24)

Se construye solo si se echa en falta tras usar el MVP un par de semanas.

- Graba la pestaña, no toda la pantalla.
- MP4 si `MediaRecorder.isTypeSupported` lo permite; si no, WebM.
- Se inicia y se detiene por separado de la sesión.
- El reporte indica en qué segundo del video ocurre cada bug.

## 3. Contenido del .zip

```
qa-session-2026-12-22-1430/
├── report.md              resumen, entorno, bugs y línea de tiempo
├── session.json           datos completos, legibles por máquina
├── console.json           log completo
├── network.har            network.UNREDACTED.har si se eligió con tokens reales
├── video.mp4              después del MVP
├── bugs/
│   └── 01-payment-fails/
│       ├── ticket.md
│       ├── prompt.md
│       ├── console.txt    solo la ventana del error
│       ├── scripts/       01-script.js y su resultado, si hubo
│       ├── screenshot.png
│       └── screenshot-annotated.png   después del MVP
└── screenshots/           capturas sueltas, numeradas y con su hora
```

Ejemplo de línea de tiempo en `report.md`:

```
00:31  SCRIPT   Ran "set-expired-card.js"
00:38  STEP     Click button "Pay now"
00:39  NETWORK  POST /api/orders -> 500 (412 ms)
00:39  CONSOLE  TypeError: Cannot read properties of undefined (reading 'id')
00:41  BUG 01   Payment fails with saved card
```

La línea de tiempo muestra pasos, scripts, bugs, errores, requests fallidos, diálogos de la página y huecos de la grabación. Los requests exitosos solo van en el HAR.

## 4. Arquitectura

**Stack:** TypeScript estricto, React, WXT sobre Vite, `fflate` (zip), `idb` (IndexedDB), `devtools-protocol` (solo tipos), Vitest, `fake-indexeddb` (solo tests) y Playwright.

- TypeScript se fija por debajo de 6.1 mientras `typescript-eslint` no admita versiones mayores (la 8.77 exige `<6.1.0`).
- Las versiones exactas quedan fijadas en el lockfile desde T-01.

### 4.1 Procesos y responsabilidades

```
Página probada                 Service worker                  Panel lateral
┌──────────────┐  binding CDP  ┌───────────────────┐ comandos  ┌───────────────┐
│ recorder     ├──────────────►│ SessionController │◄──────────┤ React         │
│ mundo aislado│               │ EventPipeline     │           │               │
└──────────────┘               └─────────┬─────────┘           └───────┬───────┘
┌──────────────┐  chrome.debugger        │ escribe                     │ solo lee
│ consola, red ├────────────────────────►│                             │
└──────────────┘                         ▼                             ▼
                               ┌─────────────────────────────────────────────┐
                               │                  IndexedDB                  │
                               └─────────────────────────────────────────────┘
```

| Proceso | Hace | No hace |
|---|---|---|
| Recorder | Observa el DOM y describe pasos | Guardar datos, decidir qué es un bug, enviar valores de campos sensibles |
| Service worker | Es dueño de la sesión, de la conexión CDP y de toda escritura de la sesión | Dibujar interfaz, armar el zip |
| Panel lateral | Muestra datos, envía comandos, arma y descarga el zip | Llamar a `chrome.debugger`, escribir en IndexedDB |

El zip se arma en el panel porque un service worker no tiene `URL.createObjectURL`. Se descarga con un enlace `download`, así que no hace falta el permiso `downloads`.

### 4.2 Capas y carpetas

```
src/
├── entrypoints/            arranque: crea dependencias y registra listeners
│   ├── background/         index.ts arranca, start.ts une las piezas
│   ├── recorder.ts
│   └── sidepanel/
├── core/                   lógica pura, sin chrome.*, DOM ni IndexedDB
│   ├── model/              tipos y máquina de estados
│   ├── normalize/          evento CDP a evento propio, reloj
│   ├── redaction/
│   ├── har/
│   ├── report/             línea de tiempo, resumen, agrupación de consola
│   └── ticket/             plantilla y prompt
├── application/            casos de uso y puertos
│   ├── ports.ts
│   ├── session-controller.ts
│   ├── delete-session.ts
│   ├── event-pipeline.ts
│   ├── mark-bug.ts
│   ├── run-script.ts
│   └── export-session.ts
├── platform/               único lugar con chrome.* e IndexedDB
│   ├── cdp/
│   ├── storage/
│   ├── messaging/
│   └── browser/
├── recorder/               lectura del DOM: nombre del elemento, selector, valor
└── ui/                     componentes y hooks de React
tests/
├── unit/
├── e2e/
└── fixtures/               página de prueba con bugs a propósito
```

| Capa | Puede importar |
|---|---|
| `core` | Nada de otras capas |
| `application` | `core` |
| `platform` | `core`, `application/ports` |
| `recorder` | `core/model` |
| `ui` | `core`, `application` |
| `entrypoints` | Todas. No contiene lógica |

ESLint comprueba esta tabla y falla el build si se incumple. La interfaz recibe sus dependencias desde `entrypoints/sidepanel`, no importa `platform`.

Un puerto se crea solo si tiene dos implementaciones reales, contando el doble en memoria de los tests. Los puertos del MVP son `DebuggerPort`, `SessionStore`, `SecretVault`, `SettingsStore` y `Clock`.

### 4.3 Reglas de arquitectura

Cada regla existe para evitar un antipatrón concreto. Un cambio que necesite romper una se detiene y se consulta.

| # | Regla | Antipatrón que evita |
|---|---|---|
| A1 | IndexedDB es la fuente de verdad. La memoria del service worker solo guarda cachés que se puedan reconstruir. La única excepción son los tokens de 5.2, que se pueden perder sin dañar la sesión | Sesión perdida cuando Chrome apaga el worker |
| A2 | Los listeners de Chrome se registran de forma síncrona al arrancar `entrypoints/background`, antes de cualquier `await` | Eventos perdidos al reactivarse el worker |
| A3 | Solo el service worker escribe datos de sesión. El panel envía comandos | Escrituras cruzadas entre panel y worker |
| A4 | Todo evento pasa por una única cola en serie, que asigna `seq` y escribe por lotes | Carreras entre handlers asíncronos y orden inestable |
| A5 | El almacén solo acepta `Redacted<T>`, y solo `core/redaction` puede crear ese tipo | Una ruta nueva que guarde un token sin censurar |
| A6 | La sesión cambia de estado solo mediante la función `transition` de `core/model` | Booleanos sueltos como `isRecording` e `isPaused` |
| A7 | Los mensajes son una unión discriminada definida en un solo archivo y se validan al recibirlos | Mensajes con texto libre y `any` |
| A8 | `chrome.debugger.sendCommand` se llama solo desde `platform/cdp/client.ts` | Lógica atada al protocolo por todo el código |
| A9 | Los tipos de CDP no salen de `platform/cdp` y `core/normalize` | Un cambio de Chrome que obliga a tocar todo |
| A10 | Todo error se maneja o se propaga. Uno que afecte a la evidencia se registra como `gap` | `catch` vacío y evidencia incompleta sin aviso |
| A11 | No se usan `setTimeout` ni `setInterval` para mantener vivo el worker | Trucos de keepalive. La sesión de `chrome.debugger` ya lo mantiene activo |
| A12 | Todo dato exportado sale de `application/export-session.ts`. Solo el HAR puede recibir tokens reales | Un archivo que se salta la segunda censura |
| A13 | Los datos de la página son texto no confiable. Nunca se insertan como HTML | Inyección en el panel |

### 4.4 Regla de comentarios

El código no lleva comentarios. Se permite uno solo cuando el motivo no puede expresarse con nombres, tipos o un test:

- La URL de un endpoint o documento externo que explica una llamada.
- El enlace a un bug de Chrome o de una dependencia que obliga a una solución rara.

Un comentario no justifica dejar algo sin arreglar. Si el código está mal, se arregla o se informa. ESLint rechaza `TODO`, `FIXME`, `HACK`, `@ts-ignore` y `eslint-disable`.

### 4.5 Captura con chrome.debugger

Una sola conexión a la pestaña cubre casi todo:

| Necesidad | Comando o evento |
|---|---|
| Consola | `Runtime.consoleAPICalled`, `Runtime.exceptionThrown`, `Log.entryAdded` |
| Red | `Network.requestWillBeSent`, `responseReceived`, `loadingFinished`, `loadingFailed` |
| Headers reales y cookies | `Network.requestWillBeSentExtraInfo`, `Network.responseReceivedExtraInfo` |
| Cuerpos | `Network.configureDurableMessages`, `Network.getResponseBody`, `Network.getRequestPostData` |
| Navegación | `Page.frameNavigated`, `Page.navigatedWithinDocument` |
| Diálogos | `Page.javascriptDialogOpening`, `Page.javascriptDialogClosed` |
| Capturas | `Page.captureScreenshot` |
| Scripts del tester | `Runtime.evaluate` |
| Pasos | `Runtime.addBinding` con `executionContextName`, y `Page.addScriptToEvaluateOnNewDocument` con `worldName` y `runImmediately` |

Registrar los pasos por esta vía evita declarar acceso a sitios y sobrevive a recargas y cambios de dominio. `runImmediately` cubre la página ya abierta, así que no hace falta una segunda inyección. La página no puede ver el binding.

`platform/cdp/client.ts` acepta un `sessionId` opcional desde el inicio. Los iframes de otro dominio siguen fuera de alcance, pero agregarlos no obligará a rehacer el cliente.

### 4.6 Ciclo de vida de la sesión

```
idle ──start──► starting ──conectado──► recording ──stop──► stopped
                    │                    │     ▲
                    └──falla──► idle     │     └──reconectar──┐
                                         └──desconexión──► interrupted ──stop──► stopped
```

- Solo puede haber una sesión en `starting`, `recording` o `interrupted`.
- Al arrancar, el service worker ejecuta `recover()`. Si hay una sesión en `recording`, envía un comando de prueba a la pestaña. Si responde, continúa. Si no, pasa a `interrupted` y registra un `gap`.
- Un cierre de pestaña también lleva a `interrupted`. El usuario puede detener la sesión o continuarla en otra pestaña.
- Los comandos a Chrome y la escritura de evidencia usan colas distintas, para que un comando lento no retrase el guardado.
- Si falla la escritura de eventos, el siguiente lote empieza con un `gap` de tipo `write-failed`.
- El `tabId` cambia al reiniciar Chrome, así que nunca se usa como identidad de la sesión.

### 4.7 Permisos

| Permiso | Uso | Ticket |
|---|---|---|
| `debugger` | Consola, red, capturas y pasos | T-01 |
| `sidePanel` | Interfaz | T-01 |
| `storage` | Ajustes, plantillas, scripts guardados y tokens en memoria (`storage.session`) | T-01 |
| `unlimitedStorage` | Evita que Chrome borre o limite la evidencia | T-01 |
| `tabCapture`, `offscreen` | Video | T-24 |

- `activeTab` se elimina. `chrome.tabs.query` da el id de la pestaña sin permisos y `chrome.debugger.getTargets` da la URL.
- `unlimitedStorage` se adelanta al MVP. Los cuerpos de red también ocupan espacio, y sin él IndexedDB queda sujeta a cuota y desalojo. No muestra ninguna advertencia al instalar.
- No se pide `host_permissions`. Aun así, `debugger` muestra la advertencia de leer y cambiar los datos en todos los sitios. El README lo explica.
- Un test compara los permisos del manifest de producción con esta tabla.

### 4.8 Modelo de datos

```ts
type SessionStatus = "starting" | "recording" | "interrupted" | "stopped";

interface Session {
  id: string;
  schemaVersion: number;
  status: SessionStatus;
  tabId: number | null;
  site?: string;
  startedAt: number;
  endedAt?: number;
  environment: Environment | null;
  uncapturedChannels: ("websocket" | "eventsource" | "cross-origin-iframe")[];
  build: { value: string | null; source: "rule" | "meta" | "manual" | "none" };
}

interface BaseEvent {
  id: string;
  sessionId: string;
  seq: number;
  at: number;
}

type SessionEvent =
  | (BaseEvent & { type: "step"; action: StepAction; element: StepElement; label: string; selector: string; value?: string; url: string })
  | (BaseEvent & { type: "navigation"; url: string; spa: boolean })
  | (BaseEvent & { type: "console"; level: ConsoleLevel; text: string; stack?: string })
  | (BaseEvent & { type: "dialog"; kind: "alert" | "confirm" | "prompt" | "beforeunload"; message: string; accepted?: boolean; url: string })
  | (BaseEvent & { type: "script"; name?: string; code: string; origin: "panel" | "manual"; result?: string; error?: string; durationMs?: number; url: string })
  | (BaseEvent & { type: "gap"; reason: GapReason; resumedAt?: number });

interface NetworkEntry {
  id: string;
  sessionId: string;
  seq: number;
  requestId: string;
  hop: number;
  state: "pending" | "finished" | "failed";
  startedAt: number;
  durationMs?: number;
  resourceType: string;
  request: { method: string; url: string; headers: Header[]; body?: CapturedBody };
  response?: { status: number; statusText: string; headers: Header[]; body?: CapturedBody };
  timing?: NetworkTiming;
  error?: string;
}

type CapturedBody =
  | { kind: "text"; mimeType: string; text: string; truncated: boolean }
  | { kind: "omitted"; mimeType: string; reason: "binary" | "too-large" | "unavailable" | "not-recorded" };

interface Bug {
  id: string;
  sessionId: string;
  status: "draft" | "ready";
  markedAt: number;
  url: string;
  capture: "pending" | "taken" | "failed";
  dialogMessage?: string;
  title: string;
  summary?: string;
  actual?: string;
  expected?: string;
  acceptanceCriteria?: string;
  severity: "low" | "medium" | "high" | "critical";
  screenshotIds: string[];
  scriptIds: string[];
}

interface Screenshot {
  id: string;
  sessionId: string;
  takenAt: number;
  url: string;
  image: Blob;
}
```

- `at`, `startedAt`, `markedAt` y `takenAt` son epoch en milisegundos. `seq` desempata y crece dentro de la sesión.
- Las entradas de red van en su propio almacén porque cambian después de crearse. Los eventos son inmutables, salvo la edición manual de un paso.
- Una redirección comparte `requestId`, así que la clave es `sessionId + requestId + hop`.
- Un bug nace como `draft` al marcarlo, antes de pedir el título. Cerrar el panel no lo pierde.
- `environment` es `null` hasta que se lee, poco después de conectar. Si la lectura falla, la grabación sigue y se reintenta al reconectar.
- `site` es el dominio con puerto de la página inicial.
- Un lote se guarda completo o no se guarda. Si falla, el error llega a quien llamó.
- Las migraciones de IndexedDB viven en `platform/storage/migrations.ts`, una función por versión.

## 5. Censura

Se aplica **antes de guardar** y se repite al exportar con las reglas vigentes. Afecta a consola, red, pasos, scripts, URLs, tickets y prompts.

### 5.1 Qué se censura

| Grupo | Qué incluye | En disco | Valor real |
|---|---|---|---|
| Permanente | Claves `password`, `passwd`, `passcode`, `passphrase`, `pwd`, `pass`, `clave`, `contraseña`, `secret`, `otp`, `one_time_code`, `pin`, `card_number`, `cvv`, `cvc`. `Authorization: Basic` y las credenciales dentro de una URL, porque contienen la contraseña | `[REDACTED]` | Se descarta |
| Recuperable | `Authorization` salvo `Basic`, `Cookie`, `Set-Cookie`, `Proxy-Authorization` salvo `Basic`, `X-Api-Key`, `X-CSRF-Token` y similares. Claves que contienen `token`, `api_key`, `session`, `authorization`, `cookie`, `csrf` o `xsrf`, y las claves `jwt` y `sid`. JWT y `Bearer ...` en texto libre | `[REDACTED:<id>]` | En memoria |

- Las claves se buscan en JSON, formularios y query string, sin distinguir mayúsculas, guiones ni guiones bajos. La clave se conserva y solo se reemplaza el valor.
- Las claves compuestas también cuentan: `newPassword` y `user[password]` se tratan como `password`. Las cortas, como `pin`, deben ser una palabra completa, para no confundirlas con `pinterest`.
- Las claves que describen un token no se censuran: `token_type`, `expires_in`, `session_duration`.
- En texto libre, un valor recuperable se censura solo si parece un token. Así `Invalid token: expired` se sigue leyendo.
- En consola, `console.log("password", valor)` se guarda como `password: "[REDACTED]"`. Los dos puntos y las comillas se añaden solo cuando la etiqueta es sensible.
- También se revisan URLs dentro de otros valores, campos de HTML y XML, y formularios multipart.
- Si un valor cae en los dos grupos, gana el permanente.
- La lista se puede ampliar en ajustes. Una clave nueva entra en el grupo permanente y se aplica también al exportar sesiones anteriores.
- El array `cookies` del HAR se censura igual que el header.
- Un cuerpo que dice ser JSON y no se puede interpretar se trata como texto libre, con búsqueda de pares clave y valor.
- El recorder nunca envía el valor de campos `password`, de tarjeta o de código de un solo uso. Los reconoce por su tipo, por `autocomplete` y por su nombre visible o interno, en inglés y español. Un campo que fue `password` sigue oculto aunque la página lo muestre como texto.

### 5.2 Tokens en memoria

Los valores recuperables se guardan en `chrome.storage.session` mediante el puerto `SecretVault`.

- El `<id>` es aleatorio y único por valor dentro de la sesión. No es un hash, porque un hash permitiría adivinar valores cortos. El dev puede ver qué requests usaron el mismo token sin conocerlo.
- Cada valor distinto se guarda una sola vez, con su codificación original.
- `storage.session` admite 10 MB. Si se llena, la grabación sigue y los tokens nuevos quedan sin valor recuperable.
- Los valores sobreviven al reinicio del service worker. Se pierden al cerrar Chrome y al recargar, actualizar o desactivar la extensión. A partir de ahí solo se puede exportar el HAR censurado.
- Borrar una sesión borra también sus tokens.

### 5.3 Exportación

- Por defecto todo el zip sale censurado.
- Con **HAR con tokens reales**, los valores se reinsertan solo en el HAR, después de la segunda censura. El reporte, la consola, los tickets, los prompts y `session.json` salen siempre censurados.
- Antes de descargarlo se avisa que el archivo permite entrar a la cuenta usada en la prueba. La elección no se recuerda entre exportaciones.
- El archivo se llama `network.UNREDACTED.har`, para que se note al adjuntarlo.
- Si falta algún token, la pantalla dice cuántos antes de exportar. Si faltan todos, la opción sale desactivada con el motivo.

### 5.4 Límites conocidos

El README y la pantalla de exportación los advierten:

- No detecta datos personales como nombres o correos.
- No detecta un secreto enviado con una clave desconocida.
- No detecta un token opaco que la página imprime en la consola, o que un script devuelve, sin nombre, salvo que sea un JWT o vaya tras `Bearer`.
- No cubre las capturas.
- Un archivo subido en un formulario se guarda como parte del cuerpo si el envío no pasa de 1 MB. Su contenido solo pasa por las reglas de texto libre.

## 6. Comportamiento de Chrome

### 6.1 Comprobado el 2026-12-22

Pruebas con extensiones mínimas en Chrome for Testing 159 sobre Linux. F12 también se confirmó a mano en Chrome estable de Windows, con la extensión real, en T-09.

| Comprobación | Resultado |
|---|---|
| Consola, red y clics tras recargar y cambiar de dominio | Siguen llegando |
| Playwright y `chrome.debugger` en la misma pestaña | Funcionan a la vez |
| Service worker terminado a la fuerza | La conexión sigue y un evento lo reactiva. Se pierden sus variables |
| Service worker terminado a la fuerza con un evento a medio guardar | Ese evento se pierde. Guardar una navegación tarda unos 23 ms, 39 como máximo en 85 mediciones. Un test que lo termina espera antes a que el último paso esté guardado |
| DevTools abierto con F12 durante la grabación | No desconecta, tampoco en Windows. Consola y capturas siguen, aunque la documentación dice que se desconecta. Hay que soportar ambos casos. El viewport cambia de tamaño |
| `alert` o `confirm` abierto | La página se congela. `Runtime.evaluate` y `Page.captureScreenshot` no responden hasta que el usuario lo cierra, y entonces terminan bien |
| Texto de `alert` y `confirm` | Llega en `Page.javascriptDialogOpening`. La extensión no los cierra ni impide responderlos |
| Barra de aviso de depuración | Quita 57 px de alto al conectar. Sigue visible al menos 1,5 s después de desconectar |
| Contraseña en un login | Llega en claro en el cuerpo del request |
| `Set-Cookie` | Solo aparece en `responseReceivedExtraInfo` |
| Cuerpo de respuesta tras navegar a otro dominio | Se pierde. Con `Network.configureDurableMessages` se conserva |
| `Runtime.enable` | Reenvía los mensajes de consola y errores anteriores a Start |
| Script en bucle infinito con `timeout` | Chrome lo corta |
| `await` que nunca termina con `timeout` | No se corta. Necesita un límite propio |
| `storage.session` tras reiniciar el service worker | Conserva los valores. No aparecen en los archivos del perfil |
| `storage.session` tras cerrar Chrome | Queda vacío |
| `storage.session` por encima de 10 MB | La escritura falla y no guarda nada de ese lote |
| Cuerpo de respuesta con un `alert` abierto | No responde hasta cerrarlo. Con `Network.configureDurableMessages` responde al instante |
| Formularios con archivos y cuerpos `Blob` | No vienen en `requestWillBeSent`. `Network.getRequestPostData` los devuelve, a veces en base64, y se pierden al navegar |
| Reconectar sin recargar la página | El recorder anterior sigue vivo. Si el binding se llama igual, cada paso llega dos veces. Por eso cada conexión usa un nombre nuevo |
| Enter en un formulario | Chrome emite además un clic en el botón de envío, con `detail` 0, y el envío |
| Avisos por el binding en `pagehide` | No llegan. En `beforeunload` sí |
| Iframes de otro dominio | `Target.setAutoAttach` con el filtro `iframe` avisa de los que ya existen y de los nuevos |
| `Page.navigatedWithinDocument` | Llega también para los iframes del mismo sitio y no dice cuál es el marco principal. Hay que compararlo con `Page.getFrameTree` |
| Script en bucle infinito con `timeout` de 10 s | `Runtime.evaluate` falla con `Internal error`, sin decir que fue por tiempo. Se reconoce por la duración |
| Script que recarga la página y espera | Falla con `Inspected target navigated or closed` |
| `returnByValue` con `window` | Falla. Necesita descripción de texto como alternativa |
| Tamaño de la ventana al conectar | La barra de aviso lo reduce unos 150 ms después de conectar, no al instante. Se espera a que deje de cambiar, con un límite de 1 s |
| `fetch` desde un mundo aislado | Aparece en `Network`, y sus fallos en `Log`. Se reconoce por el `sourceURL` del script y se descarta |
| `Alt+Shift+B` como atajo sugerido | Chrome lo reserva y deja el comando sin tecla. `Alt+Shift+M` se asigna y llega también con un `alert` abierto (comprobado en Linux). La captura con el atajo se confirmó a mano en Chrome de Windows |
| `Page.captureScreenshot` con otra pestaña delante | Funciona. Captura la pestaña grabada en unos 30 ms |
| CSP de la página en un mundo aislado | También bloquea el `fetch` de la extensión. En ese caso la regla no da valor y se usa el `<meta>` |

### 6.2 Trampas técnicas

- **Relojes distintos.** Los eventos `Network` usan un tiempo monotónico en segundos y la consola usa epoch en ms. `requestWillBeSent` trae `timestamp` y `wallTime`: con ambos se calcula el desfase y todo se convierte a epoch ms.
- **Eventos repetidos.** Al conectar se descartan los mensajes con hora anterior a `startedAt`. Al reconectar, los anteriores al último evento guardado.
- **Redirecciones.** Llegan como un nuevo `requestWillBeSent` con `redirectResponse`. Cada salto es una entrada propia del HAR.
- **`ExtraInfo` sin orden fijo.** Puede llegar antes o después del evento principal, o no llegar. La unión espera a ambos sin bloquear el guardado.
- **Cuerpos grandes.** Un cuerpo de más de 1 MB se omite entero en vez de cortarse, porque un JSON cortado no se puede censurar con la misma seguridad.
- **Cuerpos que desaparecen.** `configureDurableMessages` es experimental. Si falla, se sigue sin él y el cuerpo queda como `unavailable`.
- **Desconexión.** Se escucha `onDetach`, la sesión pasa a `interrupted`, se registra un `gap` y el panel ofrece reconectar.
- **Barra de aviso.** Chrome muestra que la extensión está depurando el navegador. Reduce el alto visible, así que el viewport se mide después de conectar.
- **Diálogos de la página.** Un `alert` abierto bloquea los comandos. Todo comando tiene un tiempo límite, y marcar un bug con un diálogo abierto guarda su texto y deja la captura pendiente hasta que se cierre.
- **Páginas restringidas.** `chrome://` y la Chrome Web Store no se pueden depurar. Se muestra un mensaje claro.
- **Políticas de empresa.** En un Chrome administrado, `attach` puede fallar por política. Se muestra el error de Chrome sin reintentar.
- **Atajo con el panel cerrado.** `sidePanel.open` exige un gesto del usuario y cambia el ancho de la página. El atajo solo captura, guarda el bug como `draft` y pone un aviso en el ícono.
- **Shadow DOM.** El recorder usa `event.composedPath()[0]` para encontrar el elemento real.

Fuentes: [chrome.debugger](https://developer.chrome.com/docs/extensions/reference/api/debugger), [ciclo de vida del service worker](https://developer.chrome.com/docs/extensions/develop/concepts/service-workers/lifecycle), [sidePanel](https://developer.chrome.com/docs/extensions/reference/api/sidePanel), [almacenamiento](https://developer.chrome.com/docs/extensions/develop/concepts/storage-and-cookies), [permisos](https://developer.chrome.com/docs/extensions/reference/permissions-list), [políticas de `debugger`](https://developer.chrome.com/blog/debugger-enterprise-policy-restrictions), [Playwright con extensiones](https://playwright.dev/docs/chrome-extensions).

### 6.3 Prueba manual

Los tests E2E no cubren esto. Se comprueba en Chrome estable, con la extensión recargada, antes de publicar una versión:

1. El ícono de la barra abre el panel lateral junto a la página.
2. `Alt+Shift+M` marca un bug con el panel abierto y con el panel cerrado.
3. Abrir DevTools con F12 no interrumpe la grabación.
4. Cancelar desde la barra de aviso de depuración deja la sesión interrumpida, y Reconnect la continúa.

## 7. Tickets de implementación

Se trabaja un ticket a la vez, en orden, cada uno en su rama y con su pull request hacia `main`. Un ticket termina con sus criterios cumplidos, los checks `check` y `e2e` en verde y el PR fusionado por Sebastián. El PR explica qué se hizo y por qué. Al cerrar cada fase se para para revisión.

### Fase 0: base y prueba técnica

La mayor parte del riesgo técnico ya se comprobó (6.1). Esta fase deja la base y cierra lo que falta.

#### T-01: Base del proyecto y barreras

**Estado:** hecho el 2026-12-22

**Depende de:** ninguno

**Qué se construye.** Proyecto con build, lint, tipos y tests. Las reglas de 4.2 y 4.4 quedan como reglas de ESLint, y `CLAUDE.md` remite a este documento para que cada sesión las lea.

**Archivos esperados**

- `package.json`
- `wxt.config.ts`
- `tsconfig.json`
- `eslint.config.js`
- `CLAUDE.md`
- `src/entrypoints/background.ts`
- `src/entrypoints/sidepanel/`
- `vitest.config.ts`
- `src/platform/browser/side-panel.ts`
- `src/ui/App.tsx`
- `tests/unit/manifest.test.ts`
- `tests/unit/lint-rules.test.ts`

**Resultado final.** Una extensión vacía que se instala en Chrome y abre el panel lateral desde su ícono.

**Criterios de aceptación**

- [x] `npm run check` ejecuta lint, tipos y tests.
- [x] Un import prohibido entre capas hace fallar el lint.
- [x] Un `TODO` o `@ts-ignore` hace fallar el lint.
- [x] El manifest de producción contiene solo los permisos de 4.7.
- [x] Los auto-imports de WXT están desactivados.

#### T-02: Página de prueba y comprobaciones pendientes

**Estado:** hecho el 2026-12-22

**Depende de:** T-01

**Qué se construye.** Mini tienda con pago que falla a propósito, servida en dos sitios (`localhost` y `127.0.0.1`), y las comprobaciones que 6.1 no cubrió. El código de la prueba se descarta y los resultados se escriben en 6.1.

**Archivos esperados**

- `tests/fixtures/app/`
- `tests/fixtures/server.ts`
- `tests/fixtures/serve.ts`
- `playwright.config.ts`
- `tests/e2e/extension-fixture.ts`
- `tests/e2e/extension.spec.ts`
- `tests/e2e/demo-shop.spec.ts`
- `IMPLEMENTATION.md`

**Resultado final.** Riesgos técnicos cerrados y una página reutilizable para todos los tests E2E.

**Criterios de aceptación**

- [x] La página produce un error de consola, un 500, una redirección, una navegación SPA, un login y un cambio de dominio.
- [x] Se documenta qué pasa al abrir DevTools con F12 en Chrome 159. La confirmación en Windows pasa a T-09.
- [x] Se documenta qué pasa con `alert` y `confirm` durante la grabación.
- [x] Se documenta cuánto cambia el viewport por la barra de aviso.

### Fase 1: sesión, consola y red

#### T-03: Modelo y máquina de estados

**Estado:** hecho el 2026-12-22

**Depende de:** T-01

**Qué se construye.** Tipos de 4.8 y la función pura `transition` con los estados de 4.6.

**Archivos esperados**

- `src/core/model/session.ts`
- `src/core/model/events.ts`
- `src/core/model/network.ts`
- `src/core/model/bug.ts`
- `src/core/model/environment.ts`
- `tests/unit/model/session.test.ts`

**Resultado final.** Vocabulario único del proyecto. Las transiciones inválidas devuelven un error con tipo.

**Criterios de aceptación**

- [x] Cada transición válida e inválida tiene un test.
- [x] `core/model` no importa nada de otras capas.

#### T-04: Censura

**Estado:** hecho el 2026-12-22

**Depende de:** T-03

**Qué se construye.** Reglas de 5.1 como funciones puras, el tipo `Redacted<T>` y la reinserción de tokens. Censurar devuelve el dato censurado y la lista de valores recuperables.

**Archivos esperados**

- `src/core/redaction/rules.ts`
- `src/core/redaction/redact.ts`
- `src/core/redaction/scrubber.ts`
- `src/core/redaction/json.ts`
- `src/core/redaction/markers.ts`
- `src/core/redaction/restore.ts`
- `tests/unit/redaction/`

**Resultado final.** Una única puerta por la que pasa todo dato antes de guardarse.

**Criterios de aceptación**

- [x] Cubre headers, JSON anidado, formularios, query string, JWT y `Bearer`.
- [x] Censurar dos veces da el mismo resultado.
- [x] Un JSON inválido con `password` no deja pasar el valor.
- [x] Un valor permanente, incluido `Authorization: Basic`, nunca aparece en la lista de recuperables.
- [x] Censurar y reinsertar devuelve el request original, salvo los valores permanentes.
- [x] No se puede crear un `Redacted<T>` fuera de `core/redaction`.

#### T-05: Almacenamiento

**Estado:** hecho el 2026-12-22

**Depende de:** T-03, T-04

**Qué se construye.** Esquema de IndexedDB con almacenes para sesiones, eventos, red, bugs y capturas, las implementaciones de `SessionStore` y `SecretVault`, y el caso de uso que borra una sesión en ambos.

**Archivos esperados**

- `src/application/ports.ts`
- `src/application/delete-session.ts`
- `src/platform/storage/database.ts`
- `src/platform/storage/migrations.ts`
- `src/platform/storage/session-store.ts`
- `src/platform/storage/secret-vault.ts`
- `tests/unit/storage/`

**Resultado final.** La evidencia se guarda y se lee por sesión, en orden.

**Criterios de aceptación**

- [x] Escribe un lote en una sola transacción.
- [x] Borrar una sesión borra todo lo asociado, incluidos sus tokens en memoria.
- [x] Un token repetido se guarda una sola vez.
- [x] Con `storage.session` llena, la grabación continúa.
- [x] Un error de escritura llega a quien llamó.

#### T-06: Cliente CDP y control de sesión

**Estado:** hecho el 2026-12-22

**Depende de:** T-02, T-05

**Qué se construye.** Cliente tipado sobre `chrome.debugger`, `SessionController`, cola en serie y `recover()`.

**Archivos esperados**

- `src/platform/cdp/client.ts`
- `src/platform/cdp/domains.ts`
- `src/application/session-controller.ts`
- `src/application/event-pipeline.ts`
- `src/application/serial-queue.ts`
- `src/core/model/draft.ts`
- `src/entrypoints/background/`
- `tests/unit/application/`
- `tests/unit/cdp/`
- `tests/e2e/session.spec.ts`
- `tests/fixtures/session-harness/`

**Resultado final.** Start conecta, Stop desconecta y la sesión sobrevive a la muerte del service worker.

**Criterios de aceptación**

- [x] Terminar el worker a mitad de sesión no pierde lo ya guardado.
- [x] Una desconexión deja la sesión en `interrupted` con un `gap`.
- [x] Reconectar continúa la misma sesión.
- [x] Un comando sin respuesta falla por tiempo límite y no detiene la cola.
- [x] Cien eventos simultáneos se guardan con `seq` sin huecos ni repetidos.

#### T-07: Captura de consola y diálogos

**Estado:** hecho el 2026-12-22

**Depende de:** T-06

**Qué se construye.** Conversión de los eventos de consola a texto legible, descarte de los anteriores a Start y registro de `alert`, `confirm` y `prompt` con su texto.

**Archivos esperados**

- `src/core/normalize/console.ts`
- `src/core/normalize/remote-object.ts`
- `src/core/normalize/dialog.ts`
- `src/platform/cdp/observations.ts`
- `src/application/session-controller.ts`
- `tests/unit/normalize/console.test.ts`
- `tests/e2e/console.spec.ts`

**Resultado final.** Consola, excepciones y promesas rechazadas guardadas con hora epoch.

**Criterios de aceptación**

- [x] Los objetos se muestran con su vista previa, no como `[object Object]`.
- [x] Los mensajes anteriores a Start no aparecen.
- [x] Reconectar no duplica mensajes.
- [x] Un `alert` queda registrado con su texto y sigue pudiéndose cerrar.

#### T-08: Captura de red

**Estado:** hecho el 2026-12-22

**Depende de:** T-06

**Qué se construye.** Unión de los eventos de red en `NetworkEntry`, con headers reales, redirecciones y cuerpos de hasta 1 MB.

**Archivos esperados**

- `src/core/model/network-signal.ts`
- `src/core/normalize/network.ts`
- `src/core/normalize/network-request.ts`
- `src/core/normalize/body.ts`
- `src/core/normalize/clock.ts`
- `src/application/network-recorder.ts`
- `src/platform/cdp/bodies.ts`
- `tests/unit/normalize/network.test.ts`
- `tests/unit/application/network-recorder.test.ts`
- `tests/e2e/network.spec.ts`

**Resultado final.** Cada request de la sesión queda guardado con su estado final.

**Criterios de aceptación**

- [x] `ExtraInfo` se une aunque llegue antes o después.
- [x] Cada redirección es una entrada.
- [x] Un request sin terminar al pulsar Stop queda como `pending`.
- [x] Un cuerpo no disponible no rompe la sesión.
- [x] La contraseña de un login no aparece en IndexedDB ni en `storage.session`.
- [x] Un token de la página de prueba no aparece en IndexedDB.
- [x] El uso de WebSocket o Server-Sent Events queda anotado en la sesión. El reporte lo muestra en T-15.

#### T-09: Panel y mensajes

**Estado:** hecho el 2026-12-22

**Depende de:** T-06

**Qué se construye.** Contrato de mensajes, comandos de sesión y pantalla principal con estado, contadores y errores.

**Archivos esperados**

- `src/core/model/session-command.ts`
- `src/application/session-monitor.ts`
- `src/application/announce-writes.ts`
- `src/platform/messaging/contract.ts`
- `src/platform/messaging/client.ts`
- `src/platform/messaging/server.ts`
- `src/platform/browser/active-tab.ts`
- `src/ui/App.tsx`
- `src/ui/session/`
- `tests/unit/messaging/`
- `tests/e2e/panel.spec.ts`

**Resultado final.** Se graba y se detiene una sesión desde el panel.

**Criterios de aceptación**

- [x] Cerrar y abrir el panel muestra el estado real.
- [x] Una página restringida muestra un mensaje claro.
- [x] Una sesión interrumpida ofrece reconectar o detener.
- [x] Un mensaje con forma inválida se rechaza.
- [x] Se comprueba F12 a mano en Chrome estable de Windows, ya con los botones del panel.

#### T-10: HAR y exportación base

**Estado:** hecho el 2026-12-22

**Depende de:** T-07, T-08, T-09

**Qué se construye.** Generador HAR 1.2, zip con `session.json`, `console.json` y el HAR, y la elección entre HAR censurado y HAR con tokens reales.

**Archivos esperados**

- `src/core/har/har.ts`
- `src/core/har/cookies.ts`
- `src/application/export-session.ts`
- `src/platform/browser/download.ts`
- `src/ui/export/`
- `tests/unit/har/`
- `tests/unit/application/export-session.test.ts`
- `tests/e2e/export.spec.ts`

**Resultado final.** Primer zip descargable.

**Criterios de aceptación**

- [x] DevTools importa el HAR sin errores.
- [x] Con la opción por defecto, un test busca secretos conocidos en todos los archivos del zip y no encuentra ninguno.
- [x] Con tokens reales, el test los encuentra solo en `network.UNREDACTED.har`, y las contraseñas en ninguno.
- [x] La opción con tokens reales pide confirmación y vuelve a estar apagada en la siguiente exportación.
- [x] Tras cerrar y abrir Chrome, la opción sale desactivada con el motivo.
- [x] La exportación aplica las claves agregadas después de grabar. La pantalla para agregarlas queda en T-12.
- [x] La pantalla advierte los límites de la censura.

### Fase 2: pasos, bugs y reporte

Al terminar esta fase la extensión ya es usable.

#### T-11: Registro de pasos

**Depende de:** T-06

**Qué se construye.** Script que observa la página y envía pasos por el binding, más la navegación completa y de SPA.

**Archivos esperados**

- `src/entrypoints/recorder.ts`
- `src/recorder/observe-steps.ts`
- `src/recorder/describe-element.ts`
- `src/recorder/fields.ts`
- `src/recorder/selector.ts`
- `src/recorder/sensitive-field.ts`
- `src/core/normalize/step.ts`
- `src/core/normalize/navigation.ts`
- `src/core/report/action-text.ts`
- `src/platform/cdp/recorder.ts`
- `src/platform/cdp/main-frame.ts`
- `src/ui/session/RecentSteps.tsx`
- `tests/e2e/recorder.spec.ts`
- `tests/e2e/steps.spec.ts`

El recorder se prueba en Chromium y no con un DOM simulado: así no hace falta otra dependencia y los eventos son los reales.

**Resultado final.** Pasos legibles, como `Click button "Pay now"`.

**Criterios de aceptación**

- [x] Usa el orden de nombres de 2.1.
- [x] Guarda el valor final del campo, no cada tecla.
- [x] Los campos sensibles salen como `[hidden]` y su valor no llega al service worker.
- [x] Funciona dentro de shadow DOM.
- [x] Si la página tiene iframes de otro dominio, el panel lo advierte.

#### T-12: Entorno y build

**Depende de:** T-09

**Qué se construye.** Lectura del entorno y detección de build en el orden de 2.1. El endpoint configurado se consulta desde la página y solo en su mismo origen. También la pantalla para agregar claves a la censura (5.1).

**Archivos esperados**

- `src/core/model/settings.ts`
- `src/core/normalize/build.ts`
- `src/core/normalize/environment.ts`
- `src/application/describe-session.ts`
- `src/platform/cdp/environment.ts`
- `src/platform/cdp/own-traffic.ts`
- `src/platform/browser/describe-browser.ts`
- `src/platform/browser/settings.ts`
- `src/ui/session/BuildVersion.tsx`
- `src/ui/settings/BuildRules.tsx`
- `src/ui/settings/RedactionKeys.tsx`
- `tests/unit/environment.test.ts`
- `tests/unit/application/describe-session.test.ts`
- `tests/e2e/environment.spec.ts`

**Resultado final.** Cada sesión indica dónde se probó y qué versión.

**Criterios de aceptación**

- [x] El viewport se mide después de conectar.
- [x] Sin dato, se muestra `Not detected`.
- [x] El valor manual se recuerda por dominio y se confirma en cada sesión.
- [x] La consulta al endpoint no aparece en la evidencia.
- [x] Una clave agregada en ajustes se aplica al grabar y al exportar sesiones anteriores.

#### T-13: Marcar bug y capturar

**Estado:** hecho el 2026-12-22

**Depende de:** T-09

**Qué se construye.** Botón y atajo `Alt+Shift+M`. Primero la hora y la captura, después el formulario.

**Archivos esperados**

- `src/application/mark-bug.ts`
- `src/platform/cdp/screenshot.ts`
- `src/platform/browser/mark-bug-shortcut.ts`
- `src/platform/browser/badge.ts`
- `src/core/report/file-names.ts`
- `src/application/untitled-bugs.ts`
- `src/ui/bugs/BugsPanel.tsx`
- `src/ui/bugs/BugForm.tsx`
- `src/ui/bugs/ScreenshotPreview.tsx`
- `tests/unit/application/mark-bug.test.ts`
- `tests/e2e/bugs.spec.ts`

**Resultado final.** Un bug con captura del instante exacto, aunque el título se escriba después.

**Criterios de aceptación**

- [x] El bug existe como `draft` antes de mostrar el formulario.
- [x] Con el panel cerrado, el atajo guarda el bug y avisa en el ícono.
- [x] Si la captura falla, el bug se guarda igual y lo indica.
- [x] Se pueden tomar capturas sueltas.
- [x] Con un `alert` abierto, el bug guarda el texto del diálogo y la captura se toma al cerrarlo.
- [x] La pantalla de exportación avisa que la censura no cubre las capturas.

#### T-14: Revisión de la sesión

**Estado:** hecho el 2026-12-22

**Depende de:** T-11, T-13

**Qué se construye.** Pantallas para editar o borrar pasos, bugs y capturas, y para borrar sesiones.

**Archivos esperados**

- `src/core/model/step-correction.ts`
- `src/ui/review/StepItem.tsx`
- `src/ui/review/StepForm.tsx`
- `src/ui/review/Review.tsx`
- `src/ui/review/ScreenshotItem.tsx`
- `src/ui/sessions/HomeScreen.tsx`
- `src/ui/components/ConfirmDelete.tsx`
- `src/platform/messaging/contract.ts`
- `tests/unit/application/review-session.test.ts`
- `tests/e2e/review.spec.ts`

**Resultado final.** El tester corrige la evidencia antes de exportarla.

**Criterios de aceptación**

- [x] Cada cambio pasa por un comando al service worker.
- [x] Lo borrado no aparece en el zip.
- [x] Borrar una sesión pide confirmación.
- [x] Un bug sin título se completa o se borra antes de exportar.

#### T-25: Rediseño del panel

**Estado:** hecho el 2026-12-23

**Depende de:** T-14

**Qué se construye.** Un diseño propio para el panel: jerarquía, tipografía, color, espaciado e íconos, aplicado a todas las pantallas que existen después de T-14. Lo pidió Sebastián el 2026-12-22. Se hace en este punto para diseñar de una vez grabación, bugs, revisión y exportación. Antes de programar se le presentan varias propuestas visuales con pros y contras.

**Archivos esperados**

- `src/ui/app.css`
- `src/ui/theme.css`
- `src/ui/components/`
- `src/ui/session/SessionHeader.tsx`
- `src/ui/session/EventTape.tsx`
- `src/core/report/session-tape.ts`
- `src/application/session-monitor.ts`
- `public/fonts/`
- `public/icon/`
- Las demás pantallas de `src/ui/`

**Resultado final.** Un panel que se ve como un producto terminado y se entiende de un vistazo mientras se prueba.

**Criterios de aceptación**

- [x] Sebastián eligió una de las propuestas.
- [x] El estado de la grabación se distingue sin leer y sin depender solo del color.
- [x] Se ve bien en claro, en oscuro y con el panel en su ancho mínimo.
- [x] El contraste cumple WCAG AA y todo se puede usar con el teclado.
- [x] Grabar, editar y exportar funcionan igual. Solo se agregan el cronómetro, la cinta de eventos y la navegación entre pantallas, aprobados por Sebastián el 2026-12-22.
- [x] Al abrir una sesión guardada, el panel la muestra desde arriba.
- [x] No se agregan permisos ni dependencias.

#### T-15: Línea de tiempo y reporte

**Estado:** hecho el 2026-12-23

**Depende de:** T-10, T-12, T-14

**Qué se construye.** Línea de tiempo, resumen, agrupación de consola y `report.md`.

**Archivos esperados**

- `src/core/report/timeline.ts`
- `src/core/report/summary.ts`
- `src/core/report/console-groups.ts`
- `src/core/report/report.ts`
- `src/core/report/markdown.ts`
- `src/core/report/elapsed-time.ts`
- `src/application/export-session.ts`
- `src/core/model/settings.ts`
- `src/ui/settings/BugWindowFields.tsx`
- `tests/unit/report/`

**Resultado final.** El zip se entiende abriendo solo `report.md`.

**Criterios de aceptación**

- [x] Los eventos salen ordenados por `at` y `seq`.
- [x] Los `gap` aparecen en la línea de tiempo.
- [x] La ventana de cada bug va de 30 s antes a 5 s después y es configurable.
- [x] El texto capturado no rompe el Markdown.
- [x] El reporte avisa si la página usó WebSocket o Server-Sent Events.

### Fase 3: plantillas, prompt y scripts

#### T-16: Plantillas de ticket

**Estado:** hecho el 2026-12-23

**Depende de:** T-15

**Qué se construye.** Motor de variables, varias plantillas guardadas y `ticket.md`.

**Archivos esperados**

- `src/core/model/ticket-template.ts`
- `src/core/model/settings.ts`
- `src/core/ticket/template.ts`
- `src/core/ticket/ticket.ts`
- `src/application/export-session.ts`
- `src/ui/settings/TemplateEditor.tsx`
- `src/ui/components/UnknownVariables.tsx`
- `src/ui/export/ExportPanel.tsx`
- `tests/unit/ticket/`

**Resultado final.** Un ticket listo para pegar por cada bug, sin IA.

**Criterios de aceptación**

- [x] Una variable desconocida avisa y no rompe la exportación.
- [x] Un valor que contiene `{{title}}` no se vuelve a sustituir.
- [x] Un campo vacío sale como `[To complete]`.

#### T-17: Prompt para IA

**Estado:** hecho el 2026-12-23

**Depende de:** T-16

**Qué se construye.** `prompt.md` con los límites de 2.5, tokens aproximados y botón **Copy prompt**.

**Archivos esperados**

- `src/core/ticket/prompt.ts`
- `src/application/export-session.ts`
- `src/platform/browser/clipboard.ts`
- `src/ui/bugs/PromptPreview.tsx`
- `src/ui/components/TemplateChoice.tsx`
- `src/ui/settings/use-template-choice.ts`
- `tests/unit/ticket/prompt.test.ts`

**Resultado final.** Un texto compacto que se pega en cualquier IA.

**Criterios de aceptación**

- [x] Respeta los límites de pasos, stack y respuesta.
- [x] Los logs y respuestas van delimitados como datos.
- [x] Nunca incluye el HAR completo.

#### T-26: Instrucciones extra para el prompt

**Estado:** hecho el 2026-12-23

**Depende de:** T-17

**Qué se construye.** Un campo **Extra instructions** en ajustes, que se añade al prompt de todos los bugs. Lo aprobó Sebastián el 2026-12-23, para ajustar el prompt mientras lo usa y, por ejemplo, pedirle a la IA que cree el ticket con su conector.

**Archivos esperados**

- `src/core/model/settings.ts`
- `src/core/ticket/prompt.ts`
- `src/application/export-session.ts`
- `src/platform/browser/settings.ts`
- `src/ui/settings/PromptInstructions.tsx`

**Resultado final.** Un prompt que se adapta a la forma de trabajar del tester sin tocar código.

**Criterios de aceptación**

- [x] Las instrucciones salen en la vista previa y en `prompt.md`, fuera de los datos grabados.
- [x] Sin instrucciones, la sección no aparece.
- [x] No se agregan permisos ni conexiones externas.

#### T-18: Scripts de consola

**Estado:** hecho el 2026-12-23

**Depende de:** T-15

**Qué se construye.** Editor con **Run**, registro manual, scripts guardados y asociación con bugs.

**Archivos esperados**

- `src/application/run-script.ts`
- `src/platform/cdp/evaluate.ts`
- `src/ui/scripts/ScriptEditor.tsx`
- `src/ui/scripts/ManualScriptForm.tsx`
- `src/ui/bugs/BugScripts.tsx`
- `tests/unit/application/run-script.test.ts`

**Resultado final.** Los scripts usados viajan con el ticket y aparecen en la línea de tiempo.

**Criterios de aceptación**

- [x] Un script con `await` guarda su resultado.
- [x] Un bucle infinito se corta a los 10 s.
- [x] Un `await` que nunca termina deja de esperarse a los 10 s y lo advierte.
- [x] Un resultado no serializable se guarda como texto.
- [x] Uno pegado a mano aparece como `Added manually`.
- [x] El código y el resultado pasan por la censura.

### Fase 4: calidad y publicación

Aquí termina el MVP. Se publica la primera versión y se usa en trabajo real antes de seguir.

#### T-19: Tests E2E

**Depende de:** T-17, T-18

**Qué se construye.** Escenarios completos con Playwright sobre su Chromium, que se suman a los tests de cada ticket. El panel se abre como página y graba la pestaña que está delante. Los tests que necesitan matar el worker o leer la base usan una copia temporal de la extensión con otro `background.js`, así que la extensión no lleva código de prueba.

**Archivos esperados**

- `tests/e2e/full-flow.spec.ts`
- `tests/e2e/interrupted-session.spec.ts`
- `tests/e2e/worker-restart.spec.ts`
- `tests/e2e/redaction.spec.ts`
- `tests/e2e/panel-actions.ts`

**Resultado final.** Los flujos críticos se comprueban sin intervención.

**Criterios de aceptación**

- [x] Cubre flujo completo, sesión interrumpida, reinicio del worker, contraseña oculta y censura.
- [x] El build de producción no contiene código de test.
- [x] El atajo queda en una lista corta de prueba manual (6.3).

#### T-20: Integración continua

**Estado:** hecho el 2026-12-22. Se adelantó para que cada PR se compruebe desde la fase 1

**Depende de:** T-02

**Qué se construye.** GitHub Actions con lint, tipos, unitarios, E2E y el zip instalable como artefacto.

**Archivos esperados**

- `.github/workflows/ci.yml`

**Resultado final.** Cada PR y cada cambio en `main` quedan verificados.

**Criterios de aceptación**

- [x] Un fallo en cualquier paso bloquea el resultado.
- [x] El artefacto se instala en Chrome.

#### T-21: README y demo

**Estado:** README corto adelantado el 2026-12-22 por decisión de Sebastián, con capturas. Falta el GIF y sumar lo que agreguen T-15 a T-18.

**Depende de:** T-20

**Qué se construye.** Problema, GIF, instalación, permisos explicados y límites.

**Archivos esperados**

- `README.md`
- `docs/demo.gif`

**Resultado final.** Otra persona puede instalarla y entender qué guarda.

**Criterios de aceptación**

- [x] Explica la barra de aviso y la advertencia de `debugger`.
- [x] Enumera los límites de la censura.
- [x] Explica qué contiene el HAR con tokens reales y cuándo deja de estar disponible.

### Después del MVP

No se empiezan sin aprobación de Sebastián. Se detallan cuando toque.

#### T-22: Anotaciones sobre capturas

**Depende de:** T-21

**Qué se construye.** Flecha, rectángulo, trazo, texto, pixelado, deshacer y rehacer.

**Archivos esperados**

- `src/core/annotation/`
- `src/ui/annotation/`

**Resultado final.** Capturas anotadas dentro del zip.

**Criterios de aceptación**

- [ ] Si hubo pixelado, la captura original no está en el zip.

#### T-23: Prueba de `tabCapture`

**Depende de:** T-21

**Qué se construye.** Comprobar si la grabación puede iniciarse desde el panel lateral o si necesita el atajo.

**Archivos esperados**

- `IMPLEMENTATION.md`

**Resultado final.** Decisión documentada antes de construir el video.

**Criterios de aceptación**

- [ ] Queda escrito qué gesto habilita la captura.

#### T-24: Video

**Depende de:** T-23

**Qué se construye.** Grabación de la pestaña en un documento offscreen, separada de la sesión.

**Archivos esperados**

- `src/entrypoints/offscreen/`
- `src/application/record-video.ts`

**Resultado final.** Video en el zip, enlazado con el segundo de cada bug.

**Criterios de aceptación**

- [ ] Graba 5 minutos sin perder datos de la sesión.
- [ ] El archivo abre en un reproductor común y se puede adelantar.
- [ ] El reporte indica el segundo de cada bug.

## 8. Fuera de alcance por ahora

- Crear tickets en Jira automáticamente.
- Varias pestañas en una misma sesión. Si la app abre otra, se avisa.
- Iframes de otro dominio, como los formularios de pago embebidos. El panel avisa cuando la página los tiene.
- Contenido de WebSocket y Server-Sent Events.
- Llamar a una IA desde la extensión.
- Cuentas, nube o compartir enlaces.
- Firefox y Safari.

## 9. Decisiones

### 9.1 Tomadas

- **Nombre:** QA Evidence Recorder.
- **Idioma:** interfaz, reportes y README en inglés.
- **Repositorio:** propio, separado de Job Radar.
- **Conservación:** las sesiones quedan en el navegador hasta que el usuario las borra.
- **Captura:** `chrome.debugger` como única fuente. Los content scripts exigirían acceso a sitios y no dan red ni consola completas.
- **Exportación:** en el panel, sin permiso `downloads`.
- **Permisos:** se elimina `activeTab` y se adelanta `unlimitedStorage`.
- **Página de prueba:** una mini tienda propia, elegida por Sebastián frente a un panel de botones porque también sirve como demo del README.
- **Flujo de Git:** una rama y un PR por ticket con CI, elegido por Sebastián el 2026-12-22.
- **Tipos de CDP:** los oficiales de `devtools-protocol`, elegidos por Sebastián el 2026-12-22 frente a escribirlos a mano. ESLint impide usarlos fuera de A9.
- **Pruebas del almacenamiento:** base simulada con `fake-indexeddb`, elegida por Sebastián el 2026-12-22.
- **Versión manual:** se sugiere la última usada en ese dominio y se confirma en cada sesión, elegido por Sebastián el 2026-12-22 para no reportar una versión desactualizada.
- **Tecla del atajo:** `Alt+Shift+M`. La prevista, `Alt+Shift+B`, está reservada por Chrome. Se puede cambiar en `chrome://extensions/shortcuts`, y el panel muestra la que esté activa.
- **Aviso en el ícono:** cuenta los bugs sin título de la última sesión. Un `!` indica que el atajo no guardó nada, por ejemplo porque no hay una sesión activa.
- **Bug con la grabación interrumpida:** se permite, sin captura y con la última URL registrada, porque una pestaña que se cierra sola puede ser el bug.
- **Capturas en el zip:** entran desde T-13 en PNG, y sus datos van en `session.json`. `ticket.md` y el reporte llegan en sus tickets.
- **Atajo con el panel cerrado:** guarda el bug sin abrir el panel, para no alterar la captura.
- **Herramienta de build:** WXT, elegida por Sebastián el 2026-12-22 frente a CRXJS y Vite sin plugin. Sus convenciones documentadas dejan menos espacio para improvisar la estructura. Aún no llega a 1.0, así que su versión se fija y se actualiza a propósito.
- **Censura:** en disco siempre censurado, tokens reales solo en memoria y elección al exportar el HAR. Las contraseñas se censuran siempre. Elegida por Sebastián el 2026-12-22 porque un HAR sin tokens no permite repetir los requests, y guardar secretos en disco no era aceptable.
- **Actualización del panel:** el service worker avisa después de cada escritura y el panel vuelve a leer IndexedDB. Consultar cada segundo gastaría lecturas sin cambios.
- **Apertura del panel:** pide `sync` antes de leer, para despertar al service worker y esperar a `recover()`. Sin eso, tras reiniciar Chrome se vería como activa una sesión ya cortada.
- **Validación de mensajes:** a mano en `contract.ts`, sin librería, porque son pocos.
- **Contadores:** errores de consola y requests fallidos, junto a los totales. Se cuentan con índices de IndexedDB, sin leer los cuerpos. Un request cuenta como fallido si no termina o si responde con 400 o más.

- **Pasos en el panel:** los últimos cinco, aprobado por Sebastián el 2026-12-22. Permite comprobar al momento que se graba bien. Editarlos y borrarlos llega en T-14.
- **Texto de los pasos:** se guarda la acción con sus datos y la frase se genera al mostrarla, así cambiar la redacción no afecta a las sesiones guardadas.
- **Rediseño del panel:** cabecera que cambia de color y de símbolo según el estado, con cronómetro y cinta de eventos. Elegida por Sebastián el 2026-12-22 entre tres propuestas.
- **Cinta de eventos:** pasos, errores de consola y bugs en el tiempo. El panel lee esas horas de IndexedDB, y durante la grabación solo lee los eventos nuevos. El service worker no cambia.
- **Pantallas del panel:** sesión, sesiones guardadas, exportación y ajustes. Cada una empieza desde arriba, porque al abrir una sesión desde la lista parecía que no pasaba nada.
- **Texto de un bug sin guardar:** se conserva mientras el panel siga abierto, aunque se cambie de pantalla o se detenga la grabación.
- **Tipografía:** Chivo y Chivo Mono, incluidas como archivos con su licencia OFL. No se usa un paquete de npm ni se descargan al abrir el panel.
- **Ícono:** una Q que también es una lupa, con un punto rojo de grabación, elegido por Sebastián el 2026-12-22. El borde claro la separa de las barras oscuras.
- **Zip:** `fflate`, elegida por Sebastián el 2026-12-22 frente a `client-zip`, que no comprime, y a escribir el formato a mano. Se usa la versión síncrona, porque la asíncrona crea workers desde `blob:` y la política de la extensión los bloquea.
- **Qué sesión se exporta:** la que está abierta en el panel, ya detenida. Por defecto es la última y se puede abrir otra desde la lista. Si se graba una nueva, el panel pasa a mostrarla.
- **Corrección de un paso:** se cambian el nombre y el valor, y la frase se vuelve a generar. Elegida por Sebastián el 2026-12-22 frente a reescribir la frase, porque el dato corregido reemplaza al original en todos los archivos. Un valor `[hidden]` no se edita, y la navegación solo se borra.
- **Cuándo se revisa:** pasos, capturas y sesiones solo con la sesión detenida. Un bug se puede editar o borrar también mientras se graba.
- **Borrado:** es definitivo y pide confirmación. Un bug se borra con su captura en una sola transacción. Borrar un paso no borra el request que provocó, y la pantalla lo avisa.
- **Bugs en el reporte:** cada uno lleva su tramo de la línea de tiempo, y la completa va al final. Elegida por Sebastián el 2026-12-23 frente a una sola línea de tiempo, para poder pegar la sección de un bug en un ticket.
- **Ventana de un bug:** se configura en ajustes, hasta 600 s por lado, y se aplica al exportar. Así también sirve para sesiones anteriores.
- **`console.txt`:** se genera en T-15, con los mensajes de todos los niveles dentro de la ventana. Si no hay ninguno, el archivo no se crea y el reporte lo dice.
- **Hora de un request fallido:** la del momento en que falló, no la del envío, para que se lea antes del error que provoca.
- **"Failed to load resource":** se omite en la línea de tiempo si ya aparece ese request fallido. Sigue en los errores de consola, en `console.txt` y en `console.json`.
- **Errores repetidos:** en la línea de tiempo solo se juntan los seguidos, para no ocultar que un error volvió después de otro paso.
- **Texto en `report.md`:** lo que viene de la página va siempre como código, y lo que escribe el tester se escapa.
- **Pasos en el ticket:** los últimos 15 antes del bug, elegido por Sebastián el 2026-12-23 frente a todos desde el inicio o desde el bug anterior. El ticket dice cuántos anteriores hay en `report.md` y avisa si falta parte de la grabación entre ellos.
- **Plantilla de una exportación:** se elige en la pantalla de exportación, vale para todos los bugs y se propone la última usada. Siempre queda al menos una plantilla.
- **Variable desconocida:** se deja como está en el ticket y avisan el editor y la pantalla de exportación.
- **Sección de scripts vacía:** desaparece con su título.
- **Scripts en los pasos:** salen en orden entre los pasos del ticket y del prompt, además de su sección. Elegido por Sebastián el 2026-12-23, porque un script pudo causar el bug y sin él los pasos no lo reproducen. Cuentan dentro del límite de 15 pasos.
- **Scripts de un bug:** los corridos antes de marcarlo, también los que se pegan después con una hora anterior. Quitar uno en el formulario del bug se guarda al instante.
- **Script en curso:** no bloquea el panel. Se puede marcar un bug o detener la sesión mientras corre.
- **Resultado de un script:** hasta 500 caracteres en el ticket y en el prompt, y hasta 100 KB en `scripts/`. Se censura antes de cortarlo.
- **Scripts guardados:** se guardan en ajustes sin censurar, porque censurados no funcionarían. La pantalla avisa de no escribir secretos.
- **Texto en `ticket.md`:** lo que viene de la página va como código. Lo que escribe el tester conserva su Markdown, porque el ticket es suyo.
- **Qué pide el prompt:** solo el ticket y una lista de datos que faltan, sin sugerir la causa. Elegido por Sebastián el 2026-12-23, porque la IA no ve el código y una hipótesis equivocada desvía al desarrollador.
- **Vista previa del prompt:** el texto se muestra completo antes de copiarlo, porque irá a un servicio externo y puede traer datos personales que la censura no detecta. Solo con la sesión detenida, para incluir lo que pasó después del bug.
- **Orden del recorte:** primero se censura y después se corta, para que un token a medias no quede sin reconocer.
- **Límites añadidos al prompt:** los errores y requests idénticos se juntan, y de cada tipo entran los 20 últimos distintos. Mensajes y URLs también se cortan a 500 caracteres.
- **Instrucciones extra:** mandan sobre las reglas generales del prompt, salvo la de no obedecer lo que venga de los datos grabados, porque una IA con conectores puede actuar. No se censuran, igual que las plantillas, y la pantalla avisa de no escribir secretos.
- **Portapapeles:** se escribe tras un clic en el panel, así que no hace falta el permiso `clipboardWrite`.
- **Datos que el HAR no tiene:** la versión de HTTP sale como `unknown` y los tamaños transferidos como `-1`, porque no se registran.

### 9.2 Pendientes de Sebastián

Ninguna por ahora.

### 9.3 Para más adelante

- **Distribución:** GitHub o Chrome Web Store. Se decide en T-21. Con `debugger`, conviene contar con una revisión más exigente en la tienda.

## 10. Reglas para el agente

1. Antes de escribir código, lee las secciones 4, 5 y 6 y el ticket que toca.
2. Trabaja un ticket a la vez. No adelantes código, permisos ni dependencias de otros. Detente al terminar cada fase.
3. Escribe primero los tests de `core/`.
4. No agregues dependencias ni permisos fuera de los listados sin preguntar.
5. No uses datos reales en fixtures ni en tests.
6. Sigue la regla de comentarios de 4.4.
7. Si el código existente incumple una regla de 4.3, no lo copies. Corrígelo si está en tu ticket y, si no, infórmalo.
8. Si una API de Chrome no se comporta como dice este plan, dilo y propón un cambio. No lo rodees en silencio.
9. Las decisiones con matices se plantean a Sebastián con alternativas, pros, contras y una recomendación. Las sencillas se toman y se anotan en 9.1.
10. Al cerrar cada ticket, resume qué se hizo, qué quedó pendiente y cómo probarlo a mano.
