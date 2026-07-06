# Plan de Ejecución — Plataforma SaaS para Comida Casera ("Sabor Underground")

> **Versión corregida.** Arquitectura: **Next.js 14 PWA (web, sin Play Store)** · Modelo de dinero: **Pure SaaS puro** · Stack: Supabase + Vercel + Stripe Billing + IA (OCR/FoodShot).
> Fecha: 2026-06-21

---

## 0. Decisiones de fondo (lee esto antes de cualquier prompt)

Dos correcciones críticas respecto al blueprint original. Estas decisiones definen TODO lo demás.

### 0.1 — Plataforma: PWA web, NO app nativa

Construimos una **Progressive Web App con Next.js**. No Expo, no Google Play, no RevenueCat.

| Razón | Beneficio concreto |
|---|---|
| Sin Google Play | Cero cuota $25, cero revisión de Google, cero rechazos por permisos/privacidad |
| Fricción cero | El cliente abre un link de WhatsApp y pide. No descarga 80 MB |
| "Instalable" igual | Android/iOS ofrecen "Agregar a pantalla de inicio" con ícono, splash y modo offline |
| Coherente con Pure SaaS | La suscripción se cobra con Stripe Billing en web, sin la comisión 15-30% de las tiendas |

> **Puerta trasera abierta:** si algún día un cliente exige estar "en la tienda", se envuelve la MISMA PWA en una **TWA (Trusted Web Activity)** con Bubblewrap y se sube a Play Store sin reescribir código. No pagamos ese costo hoy.

### 0.2 — Dinero: Pure SaaS puro (jamás tocamos la transacción)

**Eliminado del blueprint original:** Stripe Connect, split de pagos, webhooks de "arbitraje de tasas" y la fórmula `I_p = V_o × (T_c − T_e) + (C_fc − C_fe)`.

**Por qué se elimina:** esa fórmula te hacía intermediar el pago del platillo. Eso es *exactamente* lo que dispara el **Régimen de Plataformas Tecnológicas del SAT** (retención de ISR/IVA, emisión de CFDI, posible relación laboral con repartidores ante el IMSS) — justo lo que la estrategia "Pure SaaS" buscaba evitar. No puedes esquivar el régimen y al mismo tiempo quedarte con el spread de las transacciones. El "arbitraje de tasas" además es jurídicamente frágil.

**Modelo correcto — sólo cobramos por el SOFTWARE:**

```
┌─────────────┐   suscripción mensual    ┌──────────────┐
│  Comercio   │ ───────────────────────▶ │  PLATAFORMA  │  ← único dinero que tocas
│  (cocina)   │   (Stripe Billing)       │   (SaaS)     │
└──────┬──────┘                          └──────────────┘
       │ pedido del platillo (100% directo, tú NO lo tocas)
       ▼
┌─────────────┐
│   Cliente   │  paga al comercio: efectivo / CoDi / su propio MercadoPago / su CLABE
└─────────────┘
```

- La plataforma cobra **suscripción** (ej. $199–$499 MXN/mes por comercio) y/o **comisión fija de software** facturada como SaaS — NUNCA un % de cada pedido cobrado dentro de la app.
- El dinero del platillo va **100% directo comercio↔cliente**: efectivo en entrega, CoDi, transferencia SPEI/CLABE del propio comercio, o el link de MercadoPago **del propio comercio** (la plataforma sólo *muestra* el link, no lo procesa).
- Resultado fiscal: eres un **proveedor de software (SaaS)**, no una plataforma de intermediación. Emites CFDI por suscripción de software. Fuera del régimen de plataformas. Sin riesgo patronal IMSS por repartidores.

> ⚠️ **Esto no es asesoría legal.** Valida el modelo final con un contador/fiscalista en México antes de operar. La regla de oro que mantiene el blindaje: **el flujo de dinero del pedido jamás pasa por una cuenta tuya ni por tu código de pagos.**

---

## 1. Stack definitivo

| Capa | Tecnología | Pilar(es) |
|---|---|---|
| Front-end | Next.js 14 (App Router) + TypeScript + Tailwind + `next-pwa` | 1, 8 |
| Base de datos | Supabase (PostgreSQL) con RLS | 2 |
| Auth | Supabase Auth (magic link / OTP) | 6 |
| APIs | Next.js Route Handlers `/api/v1/` + validación Zod | 4 |
| Suscripciones | **Stripe Billing** (no Connect) | — |
| IA — OCR de menús | OpenAI GPT-4o-mini (Vision) ó Google Cloud Vision | — |
| IA — FoodShot | Cloudinary AI / remove.bg + composición de fondos | — |
| Mensajería | WhatsApp Cloud API + Flows | — |
| Rate limiting | Upstash Redis | 7 |
| Hosting | Vercel (front + API) · Supabase (DB) | 5 |
| CI/CD | GitHub Actions | 3, 5 |
| Monitoreo | Sentry | 10 |

---

## 2. Estructura del repositorio

```
proyecto/
├── .github/workflows/ci.yml
├── references/
│   ├── 01-build-deploy-versioning.md
│   ├── 02-data-and-apis.md
│   ├── 03-security-rate-limiting.md
│   └── 04-performance-scale-monitoring.md
├── supabase/
│   └── migrations/            # SQL versionado (esquema + RLS)
├── src/
│   ├── app/
│   │   ├── (public)/[comercio]/   # catálogo público PWA del comercio
│   │   ├── (dashboard)/           # panel del comercio
│   │   └── api/v1/                # route handlers
│   ├── services/ia/
│   │   ├── ocr.ts                 # ingesta de menús
│   │   └── foodshot.ts            # estudio fotográfico IA
│   └── lib/                       # supabase client, zod schemas, rate-limit
├── assets/checklist-produccion.md
├── .env.local                    # NUNCA al repo
└── next.config.js
```

---

## 3. Fases de construcción (con prompts listos para Claude Code)

Cada fase es secuencial. Copia el prompt, ejecútalo, revisa, commitea, sigue.

### Fase 1 — Cimientos, versiones y CI/CD (Pilares 3, 5)

**1.1 Inicializar**
> "Inicializa un proyecto Next.js 14 con App Router, TypeScript y Tailwind CSS. Crea un `.gitignore` robusto que excluya `.env*`, `node_modules`, `.next` y todo build. Crea `.env.example` con las claves vacías documentadas. Haz el primer commit."

**1.2 CI/CD**
> "Lee `references/01-build-deploy-versioning.md` y genera `.github/workflows/ci.yml` (GitHub Actions) que en cada push y PR ejecute: lint, type-check de TypeScript, tests unitarios y build de producción. Configura el build para fallar si genera source maps en producción."

### Fase 2 — Datos descentralizados y RLS (Pilar 2)

**2.1 Esquema** *(nota: sin tabla de pasarela de pagos — Pure SaaS)*
> "Lee `references/02-data-and-apis.md` y escribe la migración SQL para PostgreSQL/Supabase en `supabase/migrations/`. Tablas: `comercio`, `producto`, `repartidor`, `pedido` y `suscripcion` (estado del plan SaaS vía Stripe Billing). Los pedidos se vinculan directo al `comercio`. NO incluyas tablas ni campos para procesar pagos de pedidos: el dinero del platillo es externo (efectivo/CoDi/link propio del comercio); guarda sólo `metodo_pago_externo` como texto informativo."

**2.2 RLS**
> "Escribe las policies RLS para todas las tablas. Aplica `ENABLE ROW LEVEL SECURITY` (deny by default). Un comercio sólo lee/escribe sus propios productos, pedidos y su suscripción. Un repartidor sólo ve los pedidos que un comercio de su red le asignó. El catálogo público (`producto` de un comercio activo) es legible sin auth sólo en lectura."

### Fase 3 — Backend, seguridad y rate limiting (Pilares 4, 6, 7)

**3.1 APIs + Zod**
> "Crea rutas `/api/v1/` con Next.js Route Handlers para gestión de productos y pedidos. Valida TODA entrada con Zod. Versiona en `/v1/`, paginación en listados, formato de error uniforme. Los endpoints de menú deben aceptar la estructura JSON que produce el motor de OCR."

**3.2 Rate limiting**
> "Lee `references/03-security-rate-limiting.md`. Implementa middleware con Upstash Redis: máx 100 req/min por IP en rutas públicas, 5 req/min en `/login` y en los endpoints de IA (OCR/FoodShot, que son caros). Responde 429 con `Retry-After`."

**3.3 Suscripciones SaaS (reemplaza el viejo paso de split)**
> "Integra Stripe Billing para cobrar la suscripción mensual del software a cada comercio. Crea el webhook `/api/v1/webhooks/stripe` que escuche `checkout.session.completed`, `invoice.paid` e `invoice.payment_failed` y actualice la tabla `suscripcion`. Verifica la firma del webhook. NO se procesa ningún pago de pedidos de comida aquí."

### Fase 4 — Motor IA y UX fricción cero

**4.1 OCR de menús**
> "Crea `src/services/ia/ocr.ts` que reciba la foto de un menú casero (pizarra, libreta, papel) y, vía GPT-4o-mini Vision (o Google Cloud Vision), devuelva JSON estructurado: `nombre_platillo`, `precio`, `descripcion_sugerida`, `categoria`. Maneja errores y baja confianza pidiendo confirmación al comercio."

**4.2 FoodShot AI**
> "Crea `src/services/ia/foodshot.ts` que tome la foto rústica de un platillo, remueva el fondo (Cloudinary AI / remove.bg) y componga el platillo sobre fondos predefinidos (madera, pizarra). Devuelve la URL de la imagen procesada."

**4.3 WhatsApp Flows**
> "Crea `/api/v1/webhooks/whatsapp` para WhatsApp Cloud API. Procesa payloads de WhatsApp Flows para que el cliente vea el menú del comercio, elija platillos y capture su dirección dentro del chat, creando el `pedido` en Supabase. Verifica el token de verificación y la firma."

### Fase 5 — PWA y performance (Pilares 1, 8)

**5.1 Catálogo PWA**
> "Diseña el catálogo público del comercio mobile-first con Tailwind. Configura `next-pwa` con Service Worker y estrategia Stale-While-Revalidate para imágenes de platillos y assets. Debe cargar bien en 3G/4G intermitente. Añade manifest con ícono y splash para 'Agregar a inicio'."

**5.2 Build de producción**
> "Configura `next.config.js`: `productionBrowserSourceMaps: false`, compresión gzip/brotli, hashes únicos en assets estáticos. Verifica que no se publiquen `.map`."

### Fase 6 — Monitoreo y auditoría (Pilar 10)

**6.1 Sentry**
> "Configura Sentry para capturar excepciones de servidor (API Routes) y cliente (PWA). Alerta si la tasa de error supera 1% de las transacciones."

**6.2 Reporte de producción**
> "Cambia a Modo Auditoría. Revisa todo el código contra los 10 pilares y las referencias. Genera un Reporte de Producción en Markdown con semáforo 🟢/🟡/🔴 por pilar y acciones priorizadas."

---

## 4. Cómo PROBAR la app (tu pregunta directa)

Como es web/PWA, probar es mucho más simple que con Expo:

1. **Local:** `npm run dev` → abre `http://localhost:3000`. Pruebas todo en el navegador de tu compu.
2. **En tu celular (misma red):** `npm run dev -- -H 0.0.0.0` y entra desde el móvil a `http://TU-IP-LOCAL:3000`. Ahí pruebas el "Agregar a pantalla de inicio".
3. **Preview en la nube (compartir con otros):** cada push a una rama genera una **URL de preview automática en Vercel**. Mandas ese link por WhatsApp y cualquiera lo prueba en su teléfono real — sin instalar nada, sin tienda.
4. **Producción:** merge a `main` → Vercel publica en tu dominio. Listo. Sin EAS, sin `.aab`, sin revisión de Google.

> Equivalencia mental: lo que en Expo era "escanear QR con Expo Go", aquí es simplemente "abrir un link". Y lo que era "subir el `.aab` a Play Console" aquí es "hacer merge a main".

---

## 5. Variables de entorno (.env.local — fuera del repo)

```
# Supabase
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=        # sólo servidor, NUNCA al cliente
# Stripe Billing (suscripción SaaS)
STRIPE_SECRET_KEY=
STRIPE_WEBHOOK_SECRET=
# IA
OPENAI_API_KEY=                   # o GOOGLE_VISION_KEY
CLOUDINARY_URL=
# WhatsApp Cloud API
WHATSAPP_TOKEN=
WHATSAPP_VERIFY_TOKEN=
# Upstash Redis
UPSTASH_REDIS_REST_URL=
UPSTASH_REDIS_REST_TOKEN=
# Sentry
SENTRY_DSN=
```

Regla: cualquier clave SIN prefijo `NEXT_PUBLIC_` jamás debe llegar al navegador.

---

## 6. Checklist de producción (semáforo)

| # | Pilar | Meta |
|---|---|---|
| 1 | Front-end | Build minificado, `sourcemap:false`, assets cacheados en PWA |
| 2 | Base de datos | RLS global activo, cero fuga de datos entre comercios |
| 3 | Versiones | Git activo, secretos fuera del histórico |
| 4 | APIs | Contratos `/v1/`, inputs con Zod, errores uniformes |
| 5 | CI/CD | Pipeline bloquea PRs con fallos en lint/tests/build |
| 6 | Seguridad | HTTPS, auth en cada endpoint, webhooks con firma verificada |
| 7 | Rate limiting | Redis en auth y endpoints de IA (caros) |
| 8 | Caché | Catálogos con TTL y Stale-While-Revalidate |
| 9 | Escalabilidad | Stateless, IA/imágenes en jobs/servicios desacoplados |
| 10 | Monitoreo | Sentry activo con alerta de error rate |
| ★ | **Fiscal/legal** | **El dinero del pedido NUNCA pasa por la plataforma** |

---

## 7. Qué mejoramos frente a las apps "monster" (Rappi/DiDi/UberEats)

| Lo que ellas desperdician | Nuestra ventaja |
|---|---|
| Comisión 25-30% por pedido que asfixia al comercio | Cuota fija de software, el comercio se queda su margen |
| Onboarding lento (contratos, fotos profesionales) | OCR + FoodShot: digitalización en 5 minutos desde una foto de libreta |
| App pesada que el cliente debe descargar | PWA por link de WhatsApp, cero instalación |
| Intermediación del dinero (fricción fiscal y comisión) | Pure SaaS: pago directo comercio↔cliente |
| Repartidores como costo laboral/legal | Red local desacoplada, sin relación patronal |
| Ignoran al negocio casero/informal | Ese ES nuestro nicho ("sabor underground") |

---

## 8. Orden recomendado de ejecución

1. Crea los 4 archivos en `references/` (pídemelos y te los genero con el contenido de cada pilar).
2. Fase 1 completa → confirma que CI pasa en verde.
3. Fase 2 → valida RLS con dos comercios de prueba (que uno NO vea datos del otro).
4. Fases 3-4 → el núcleo de valor (APIs + IA).
5. Fase 5 → PWA y velocidad.
6. Fase 6 → auditoría final y reporte semáforo antes de lanzar.

> Siguiente paso sugerido: dime **"genera las referencias y arranca la Fase 1"** y empiezo a crear el proyecto.
