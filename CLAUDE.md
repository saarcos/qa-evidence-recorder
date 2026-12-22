# QA Evidence Recorder

Extensión de Chrome para QA manual. `IMPLEMENTATION.md` es la fuente de verdad del alcance, la arquitectura y los tickets.

## Antes de escribir código

1. Lee las secciones 4, 5 y 6 de `IMPLEMENTATION.md`, y el ticket que toca en la 7.
2. Trabaja solo ese ticket. Las reglas completas para agentes están en la sección 10.

## Comandos

| Comando | Uso |
|---|---|
| `npm install` | Instala dependencias y genera los tipos de WXT |
| `npm run dev` | Abre Chrome con la extensión y recarga los cambios |
| `npm run build` | Genera `.output/chrome-mv3` |
| `npm run demo-shop` | Abre la tienda de prueba en `http://localhost:4173` |
| `npm run test:e2e` | Compila y prueba la extensión en Chromium. La primera vez, ejecuta `npx playwright install chromium` |
| `npm run check` | Lint, tipos y tests. Debe pasar antes de cerrar un ticket |

## Reglas que más se olvidan

- El código no lleva comentarios, salvo la URL de un documento externo o el enlace a un bug ajeno (4.4).
- Un error de lint se arregla en el código. No se relaja la regla ni se desactiva.
- Los auto-imports de WXT están apagados. Todo import es explícito.
- Entre capas se importa con `@/`, por ejemplo `@/core/model/session`.
- No se agregan dependencias ni permisos sin preguntar a Sebastián. Las aprobadas se instalan con `npm install --save-exact`.
