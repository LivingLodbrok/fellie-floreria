# Plan de Backend — Fellie Florería (Supabase)

Estado actual: sitio estático (HTML/CSS/JS vanilla) desplegado en Vercel. El frontend
ya trae el login con Google listo (`js/auth.js`): solo falta pegar las credenciales.

## Arquitectura

```
Navegador (sitio en Vercel)
   │  supabase-js (CDN, carga perezosa)
   ▼
Supabase (proyecto único, plan Free para arrancar)
   ├─ Auth        → Google OAuth (sesión del cliente)
   ├─ Postgres    → catálogo, pedidos, perfiles, reseñas
   ├─ RLS         → seguridad por fila en TODAS las tablas
   ├─ Storage     → fotos de arreglos (bucket público de solo lectura)
   └─ Edge Functions → notificación de pedido nuevo (WhatsApp/correo)
```

Sin servidor propio: el navegador habla directo con Supabase usando la **anon key**
(pública por diseño; la seguridad real la da RLS).

## Fase 1 — Autenticación (ya cableada en el frontend)

1. Crear proyecto en supabase.com → región `us-east-1`.
2. En Google Cloud Console: crear OAuth Client ID (tipo Web), origen autorizado
   `https://<dominio>.vercel.app`, redirect `https://<ref>.supabase.co/auth/v1/callback`.
3. Supabase → Authentication → Providers → Google: pegar Client ID + Secret.
4. Authentication → URL Configuration: Site URL = dominio de Vercel.
5. Pegar `SUPABASE_URL` y `SUPABASE_ANON_KEY` al inicio de `js/auth.js`. Listo:
   el botón "Ingresar" aparece solo.

## Fase 2 — Modelo de datos

```sql
-- Perfiles (se crea solo al primer login vía trigger)
create table perfiles (
  id uuid primary key references auth.users on delete cascade,
  nombre text, telefono text, direccion text,
  creado_en timestamptz default now()
);

-- Catálogo (migrar data/catalogo.js aquí cuando quieran editar sin deploy)
create table productos (
  id text primary key,            -- "rosas-rojas"
  nombre text not null,
  categoria text not null,        -- Monofloral | Mixto
  descripcion text,
  imagen_url text,
  destacado boolean default false,
  activo boolean default true
);
create table producto_opciones (
  id bigint generated always as identity primary key,
  producto_id text references productos on delete cascade,
  etiqueta text not null,         -- "12 rosas"
  precio integer not null         -- MXN, sin centavos
);
create table producto_colores (
  id bigint generated always as identity primary key,
  producto_id text references productos on delete cascade,
  nombre text not null, hex text not null
);

-- Pedidos (hoy viven solo en el mensaje de WhatsApp; aquí quedan registrados)
create table pedidos (
  id bigint generated always as identity primary key,
  usuario_id uuid references auth.users,   -- null si pidió sin login
  nombre_cliente text not null,
  direccion text,
  total_estimado integer not null,
  estado text default 'nuevo',   -- nuevo | confirmado | entregado | cancelado
  canal text default 'whatsapp', -- whatsapp | instagram
  creado_en timestamptz default now()
);
create table pedido_items (
  id bigint generated always as identity primary key,
  pedido_id bigint references pedidos on delete cascade,
  producto_id text, presentacion text, color text,
  cantidad integer not null default 1,
  precio_unitario integer not null
);

-- Reseñas verificadas (sustituye data/resenas.js)
create table resenas (
  id bigint generated always as identity primary key,
  usuario_id uuid references auth.users,
  nombre text not null, estrellas int check (estrellas between 1 and 5),
  comentario text not null,
  aprobada boolean default false,          -- moderación manual
  creado_en timestamptz default now()
);
```

## Fase 3 — Seguridad (RLS, obligatoria antes de exponer nada)

```sql
alter table perfiles enable row level security;
alter table productos enable row level security;
alter table producto_opciones enable row level security;
alter table producto_colores enable row level security;
alter table pedidos enable row level security;
alter table pedido_items enable row level security;
alter table resenas enable row level security;

-- Catálogo: lectura pública, escritura solo dueña (via dashboard/service role)
create policy "catalogo publico" on productos for select using (activo);
create policy "opciones publicas" on producto_opciones for select using (true);
create policy "colores publicos" on producto_colores for select using (true);

-- Perfiles: cada quien el suyo
create policy "mi perfil" on perfiles for all using (auth.uid() = id);

-- Pedidos: cualquiera puede crear (aun sin login); solo el dueño los lee
create policy "crear pedido" on pedidos for insert with check (true);
create policy "mis pedidos" on pedidos for select using (auth.uid() = usuario_id);
create policy "crear items" on pedido_items for insert with check (true);

-- Reseñas: públicas las aprobadas; crear requiere login
create policy "resenas publicas" on resenas for select using (aprobada);
create policy "crear resena" on resenas for insert with check (auth.uid() = usuario_id);
```

La dueña administra (aprobar reseñas, cambiar estado de pedidos) desde el
dashboard de Supabase — no hace falta construir un panel admin en la fase 1-3.

## Fase 4 — Integración en el frontend

| Cambio | Archivo | Qué hace |
|---|---|---|
| Guardar pedido al hacer checkout | `js/carrito.js` | Antes de abrir WhatsApp, `insert` en `pedidos` + `pedido_items` (best-effort: si falla, WhatsApp sale igual) |
| Prellenar nombre/dirección | `js/carrito.js` | Si hay sesión, leer `perfiles` |
| "Mis pedidos" | nueva sección | `select` de `pedidos` del usuario logueado |
| Catálogo desde DB | `js/catalogo.js` | Sustituir import de `data/catalogo.js` por `select` (dejar el archivo local como fallback) |
| Reseñas desde DB | `js/ui.js` | `select` de `resenas` aprobadas + formulario para logueados |

## Fase 5 — Notificaciones (Edge Function)

- Trigger `after insert on pedidos` → Edge Function `notificar-pedido`.
- La función manda correo (Resend, gratis 100/día) o mensaje a la dueña.
- Secretos (`RESEND_API_KEY`) viven en Supabase, nunca en el frontend.

## Costos y límites

| Recurso | Plan Free | Suficiente para |
|---|---|---|
| Supabase | 500 MB DB, 50k usuarios auth/mes, 5 GB storage | años de operación de una florería local |
| Vercel Hobby | 100 GB bandwidth/mes | sobrado para sitio estático |
| Resend | 100 correos/día | notificaciones de pedidos |

**Total: $0/mes** hasta que el volumen lo justifique.

## Orden de ejecución recomendado

1. Fase 1 (auth) — 30 min, ya está cableado.
2. Fase 2 + 3 juntas (SQL de tablas + RLS en el SQL Editor) — 20 min.
3. Fase 4 pedido-a-DB (el cambio de más valor: historial de ventas) — 1-2 h.
4. Fase 5 y catálogo/reseñas desde DB — cuando la dueña quiera autogestión.
