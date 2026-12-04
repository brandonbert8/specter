# Specter

Specter es una app Next.js que recibe telemetría de PCs Windows, la guarda en PostgreSQL y permite analizarla con OpenRouter.

```text
specter.exe --key <clave> → API de Next.js → PostgreSQL
                                              └→ OpenRouter para diagnósticos
```

## Configuración web

Requiere Node.js 22.13 o posterior y una base PostgreSQL. Copia `web/.env.example` a `web/.env.local` y configura `DATABASE_URL` con la URL de conexión de PostgreSQL, además de la clave de OpenRouter.

```powershell
cd web
pnpm install
pnpm dev
```

El esquema PostgreSQL se crea automáticamente al iniciar. Su definición está en `db/schema.sql`. `DATABASE_SSL=true` activa TLS si el proveedor de PostgreSQL lo requiere.

Configura tambien `SPECTER_API_KEY_ENCRYPTION_KEY` con un secreto aleatorio de 32 bytes, como indica `web/.env.example`. Usa el mismo valor en todas las instancias; el panel lo necesita para descifrar y copiar tus claves persistentes.

Abre el workspace, crea una cuenta e inicia sesion. En la seccion API keys de la barra superior, crea una clave una sola vez. Permanece activa en PostgreSQL, sin caducidad automatica, hasta que la revoques. El valor completo se muestra al crearla; el CLI lo guarda localmente para los siguientes inicios.

## CLI de telemetría

Requiere Go 1.24 o posterior para compilar. Configura la URL de Next.js en `cli/main.go` antes de compilar el ejecutable.

```powershell
cd cli
go mod tidy
New-Item -ItemType Directory -Force bin | Out-Null
go build -trimpath -ldflags="-s -w" -o bin/specter.exe .
```

Inicia el ejecutable desde PowerShell con la clave de cuenta. El CLI muestra el inicio de sesi?n, valida la clave y confirma la conexi?n antes de enviar telemetr?a; una clave incorrecta produce un error claro. La ventana queda abierta mientras recopila datos y se detiene al cerrarla o con Ctrl+C.

```powershell
specter.exe --key sp_live_...
```

El CLI guarda la clave y el UUID estable del equipo en el archivo de configuración de Specter de Windows para los siguientes inicios. La clave se envía como `Authorization: Bearer ...`; no se incluye en el contenido de telemetría. Cada UUID de equipo pertenece a la cuenta que lo registró. Generar otra clave revoca la anterior; reinicia el CLI con la nueva clave para actualizarla.

El CLI recopila CPU, RAM, uso del disco, temperatura si Windows la expone y los cinco procesos con mayor uso de CPU y memoria. El hostname y la IP local se guardan como etiquetas y pueden cambiar.

## API de Next.js

Las rutas del workspace requieren sesión. La ruta de telemetría del CLI requiere una clave API válida.

| Método | Ruta | Uso |
| --- | --- | --- |
| `POST` | `/api/auth/register` | Crea una cuenta |
| `POST` | `/api/auth/login` | Inicia sesión |
| `POST` | `/api/auth/key` | Genera o rota la clave del CLI |
| `GET` | `/api/auth/cli` | Valida una clave del CLI |
| `GET` | `/api/devices` | Lista las PCs de la cuenta y sus capturas recientes |
| `POST` | `/api/devices/telemetry` | Recibe telemetría autenticada del CLI |
| `GET` | `/api/telemetry?device_id=<uuid>` | Devuelve una captura de la cuenta |
| `POST` | `/api/diagnose` | Analiza una captura de esa cuenta |
| `POST` | `/api/chat` | Conversación sobre un diagnóstico propio |
| `POST` | `/api/chat/stream` | Conversación transmitida por SSE |
