# IdeaPress

[فارسی](../../README.md) · [English](en.md) · [العربية](ar.md) · **Español** · [Français](fr.md) · [Deutsch](de.md) · [Português (Brasil)](pt-BR.md) · [Italiano](it.md) · [Türkçe](tr.md) · [Русский](ru.md) · [Українська](uk.md) · [简体中文](zh-Hans.md) · [繁體中文](zh-Hant.md) · [日本語](ja.md) · [한국어](ko.md) · [हिन्दी](hi.md) · [اردو](ur.md) · [বাংলা](bn.md) · [Bahasa Indonesia](id.md) · [Nederlands](nl.md) · [Polski](pl.md)

[Instalar WordPress Bridge 1.0.0](https://github.com/AlirezaRuohi/IdeaPress/releases/download/v1.0.0/ideapress-bridge-1.0.0.zip) · [Código fuente 1.0.0](https://github.com/AlirezaRuohi/IdeaPress/releases/download/v1.0.0/ideapress-source-1.0.0.zip) · [Notas de la versión](https://github.com/AlirezaRuohi/IdeaPress/releases/tag/v1.0.0)

Gestiona WordPress desde **ChatGPT y Codex**. IdeaPress ejecuta las herramientas de WordPress mediante un servidor MCP y devuelve el resultado a la misma conversación. La conexión no requiere una interfaz de chat aparte ni una clave API del modelo.

## Componentes

- **WordPress Bridge 1.0.0** permite editar archivos de temas, crear vistas previas, publicar, revertir e importar medios.
- **Servidor MCP 1.0.0** usa Streamable HTTP y OAuth/PKCE y protege las credenciales de conexión.
- **Paquete de ChatGPT/Codex** incluye manifiesto, conexión OAuth, icono e instrucciones. Se genera a partir de la URL pública del servidor.
- **Panel de conexiones** permite añadir sitios, autorizar clientes y revisar cambios. Ofrece navegación por teclado y ayuda en persa con búsqueda en `/#help`, accesible también desde la pantalla de inicio de sesión.

Un propietario puede conectar varios sitios y clientes OAuth con una cuota de recursos compartida. La transferencia nativa funciona con Worker 1.0.0 y Bridge 0.8.0 o posterior. [Transferencia de archivos e imágenes destacadas (persa)](../NATIVE-MEDIA.fa.md)

## Despliegue en Cloudflare

La versión incluye Worker, almacenamiento D1 persistente, OAuth, migraciones y configuración de Wrangler. [Configuración del plan gratuito (persa)](../CLOUDFLARE.fa.md)

```sh
npm ci
npm run cf:init
```

Al actualizar, conserva `cloudflare/wrangler.jsonc` y `cloudflare/.secrets.json` en los mismos directorios. Mantén el nombre del Worker, el identificador de D1 y `ENCRYPTION_KEY`. Si faltan los enlaces Browser o Queue, ejecuta `npm run cf:upgrade`. Después, ejecuta `npm ci`, `npm run cf:build` y `npm run cf:deploy`. En Windows CMD usa `npm.cmd`. Consulta `/health` para ver la versión activa.

## Servidor Node

Usa Node.js 24.18+ y npm. Solo necesitas Python 3 si generas de nuevo el ZIP de WordPress.

```sh
npm ci
npm run setup
npm start
```

Abre `http://localhost:3100` e inicia sesión con `ADMIN_PASSWORD` de `.env`. Guarda ese archivo en privado. Para los clientes web, publica el servicio mediante HTTPS y configura `PUBLIC_URL` con su origen público. El usuario final se conecta desde su cliente.

Instala `dist/ideapress-bridge-1.0.0.zip` desde WordPress. En **Mis sitios**, indica la URL HTTPS pública y el nivel de acceso. Abre el enlace y autoriza la conexión en WordPress. También puedes iniciar el proceso en **Herramientas → IdeaPress**. La contraseña de aplicación es una alternativa avanzada. Conserva en privado la contraseña principal. Se admiten instalaciones individuales con HTTPS público.

## Conexión con ChatGPT y Codex

Descarga el paquete desde la página de conexiones una vez que el servidor esté disponible por HTTPS o créalo con una comprobación en línea.

```sh
npm run package:chatgpt
```

El archivo `dist/ideapress-chatgpt-codex-1.0.0.zip` contiene `plugin.json`, `mcp.json` y una guía común. Usa el endpoint público y no contiene credenciales. Instálalo en la cuenta del cliente después de publicar el servicio. [OAuth y configuración del cliente y CLI (persa)](../CHATGPT-CODEX.fa.md)

## Funciones y aprobaciones

El catálogo contiene 112 herramientas para gestionar sitios, contenido, medios, comentarios, categorías, etiquetas, revisiones, ajustes, temas, archivos, vistas previas, publicación y reversión. Incluye operaciones compatibles de Elementor y actualizaciones en lote.

Las conexiones empiezan en modo estricto. El propietario puede activar el modo equilibrado por sitio y conexión para autorizar previamente acciones de bajo riesgo. Aprueba cambios sensibles en el panel o en una tarjeta compatible. Un permiso puede cubrir hasta 20 ediciones del mismo elemento en 30 minutos. Activar código o cambiar el estado de publicación requiere una autorización aparte. Las propuestas caducan en 30 minutos, las escrituras exigen el hash leído y los fallos no se reintentan automáticamente.

Publicar un tema requiere revisar la vista previa y disponer de una copia reciente de archivos y base de datos. Para comprobar PHP en temas se necesita PHP CLI. Los fragmentos nativos usan el analizador de PHP. La conexión MCP funciona sin `OPENAI_API_KEY`.

## Pruebas y alojamiento

```sh
npm run check
npm test
npm run cf:test
npm run cf:build
npm run test:wordpress
npm run package:plugin
```

Para las pruebas del navegador ejecuta `npx playwright install chromium` y `npm run test:browser`. Las comparaciones visuales requieren un entorno de pruebas y una referencia revisada. Usa almacenamiento permanente para SQLite, guarda juntos `.env` y los datos y mantén una sola réplica Node. En Cloudflare, protege D1 y la clave privada de cifrado de Worker Secrets. Ambas opciones están pensadas para un propietario.

[Despliegue](../DEPLOYMENT.md) · [Herramientas](../TOOLS.md) · [Arquitectura y seguridad](../ARCHITECTURE.md) · [Validación](../VALIDATION.md) · [Panel (persa)](../WORKSPACE-0.10.fa.md) · [Entorno de pruebas (persa)](../STAGING.fa.md) · [Historial](../../CHANGELOG.md)

IdeaPress se desarrolla de forma independiente con licencia GPL-2.0-or-later. [Comparación con WPVibe (persa)](../WPVIBE-REVIEW.fa.md) · [Notas de 0.9.0 (persa)](../REVIEW-0.9.fa.md) · [Corrección de 0.9.1 (persa)](../HOTFIX-0.9.1.fa.md)
