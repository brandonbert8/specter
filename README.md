# Specter

Specter es una app Next.js que recibe telemetría de un único CLI de Windows, la guarda en PostgreSQL y permite analizarla con OpenRouter.

```text
specter.exe (oculto en segundo plano) → API de Next.js → base PostgreSQL `specter`
                                                     └→ OpenRouter para diagnósticos
```

No hay un servicio aparte ni un instalador de Windows. El CLI se inicia y se detiene con el mismo `specter.exe`. La conexión a PostgreSQL vive exclusivamente en Next.js; el ejecutable no contiene credenciales de la base de datos.

## Next.js y la base existente

Configura `web/.env.local` a partir de `web/.env.example`. Usa la base PostgreSQL que ya existe; la URL debe terminar en `/specter`:

```env
DATABASE_URL=postgresql://USUARIO:CLAVE@HOST:5432/specter
DATABASE_SSL=false
OPENROUTER_API_KEY=sk-or-...
OPENROUTER_MODEL=nvidia/nemotron-3-super-120b-a12b:free
APP_URL=https://tu-dominio.example
```

Next.js crea las tablas `devices`, `telemetry_snapshots` y `diagnostic_sessions` dentro de esa base si todavía no existen. También puedes ejecutar `db/schema.sql` manualmente. No crea otra base de datos.

```powershell
cd web
pnpm install
pnpm dev
```

## El ejecutable de telemetría

Requiere Go 1.24 o posterior para compilar. El resultado es un único `specter.exe`.

```powershell
cd cli
go mod tidy
New-Item -ItemType Directory -Force bin | Out-Null
go build -trimpath -ldflags="-s -w -H windowsgui" -o bin/specter.exe .
```

La URL de tu app Next.js queda compilada dentro de `specter.exe`. Este repositorio no trae la URL de producción; `http://localhost:3000` solo sirve para desarrollo local. Con la URL correcta compilada, copia el archivo a cada PC Windows y ábrelo con doble clic: empieza a recopilar y enviar telemetría sin mostrar una ventana ni pedir comandos, permisos o tokens. Se ejecuta mientras la PC esté encendida; para iniciarlo después de reiniciar, vuelve a abrir el `.exe`.

Cada PC recibe un UUID persistente. El hostname y la IP local se guardan como etiquetas y pueden cambiar. Se recopilan CPU, RAM, ocupación del disco, temperatura si Windows la expone y los cinco procesos con mayor uso de CPU y memoria. La captura se envía a Next.js por HTTPS; Next.js la inserta en la base `specter`.

## API de Next.js

| Método | Ruta | Uso |
| --- | --- | --- |
| `GET` | `/api/devices` | Lista PCs y su captura más reciente |
| `POST` | `/api/devices/telemetry` | Recibe capturas de telemetría |
| `GET` | `/api/telemetry?device_id=<uuid>` | Devuelve la captura guardada |
| `POST` | `/api/diagnose` | Analiza la captura de `{ "device_id": "..." }` |
| `POST` | `/api/chat` | Conversación sobre el diagnóstico |
| `POST` | `/api/chat/stream` | Conversación transmitida por SSE |
