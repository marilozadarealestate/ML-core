# ML CORE · Real Estate Intelligence

CRM privado de Mari Lozada Real Estate. Es una reconstrucción editable del original de Manus (`core.marilozada.com`), ampliada con los módulos que necesita una inmobiliaria: inventario (incluido el alquiler por habitaciones), leads desde WhatsApp, pipeline, agenda, agentes, contratos, finanzas, reportes y automatizaciones.

- **Stack:** React 19, Vite, TypeScript, Tailwind v4, wouter, lucide y sonner (el mismo que la web pública).
- **Datos:** dos modos. *Demo*: base simulada en el navegador, para enseñar y probar. *Api*: backend real en Supabase (base de datos, sesión, archivos y bot), ya desplegado.

## Arrancar

```bash
npm install
npm run dev        # modo demo  · http://localhost:5174
npm run dev:api    # modo real  · se conecta a Supabase (.env.api)
npm run build      # dist/ en modo demo
npm run build:api  # dist/ para producción, conectado a Supabase
npm run test:bot   # pruebas del guion del bot
```

### Modo real (Supabase)

La primera vez que se abre en modo api, la pantalla de acceso pide **crear la cuenta de administración** (nombre, email y contraseña de al menos 10 caracteres). Solo funciona mientras no exista ninguna cuenta. Las demás personas se dan de alta en **Administración → Añadir persona**, con una contraseña inicial que pueden cambiar en **Mi acceso**.

La base de datos real está vacía: no trae las propiedades ni los contactos de la demo.

En el modo demo, el login muestra un botón de acceso por rol (Administración, Dirección, Comercial y ATC). Cada rol ve y puede hacer cosas distintas. La contraseña común de demo está en `src/demo/seed.ts`. Para volver a los datos iniciales: **Administración → Restablecer datos de demostración**.

> ⚠ **Datos simulados.** Las 6 propiedades son las del catálogo demo de la web pública. Los clientes, contratos, pagos y facturas son ficticios. No hay que introducir datos personales reales en el modo demo.

## Módulos

| # | Módulo | Ruta | Qué incluye |
|---|---|---|---|
| 1 | **Propiedades** | `/propiedades` | Ficha completa (48 campos por sección, garaje, referencia catastral), estados, venta o alquiler, **alquiler completo, por habitaciones o por plantas** (cada unidad con precio, estado e inquilino), fotos, **documentos** (escritura, nota simple, certificado energético…) con caducidad, propietario vinculado a un contacto, publicación en la web y dirección exacta solo con permiso. |
| 2 | **Leads** | `/leads` | Bandeja de leads de WhatsApp y otros canales. **Importación y exportación en Excel** (solo el número es obligatorio) con vista previa, deduplicación por teléfono y asignación automática por zona. Cualificación: interés, ocupantes, ingresos, mascotas, aval y clasificación. |
| 2 | **Clientes y demandas** | `/clientes`, `/clientes/360/:id` | Compradores, inquilinos y propietarios. Origen, presupuesto, preferencias, historial de interacciones y próxima acción. Cruce estricto con la cartera. |
| 3 | **Oportunidades** | `/operaciones` | Pipeline contacto inicial → visita agendada → visita realizada → negociación → cierre. Une propiedad (o habitación), cliente y agente, con probabilidad, fecha estimada, importe, ganada o perdida y motivo. |
| 4 | **Agenda** | `/agenda` | Calendario semanal por agente y vista de lista. Visitas con **recordatorio al cliente** por WhatsApp, email o SMS. Al programar o completar una visita, la oportunidad avanza sola. |
| 5 | **Equipo** | `/equipo` | Zonas por agente (para asignar leads), % de comisión, metas mensuales (honorarios y cierres) y desempeño individual. |
| 6 | **Contratos** | `/contratos` | Borradores de arrendamiento de vivienda, de temporada y de habitación, compraventa, arras y encargos. Firmas, vencimientos y renovaciones, documentos del contrato e impresión en PDF. |
| 7 | **Finanzas** | `/finanzas` | Cuotas de alquiler generadas desde el contrato, cobros y **mora**, comisiones por cobrar y por pagar a agentes, y facturas de honorarios con IVA. |
| 8 | **Reportes** | `/reportes` | Propiedades por estado y operación, leads por origen, conversión del pipeline, cierres, leads y honorarios por agente, motivos de pérdida y ocupación de habitaciones. Cada gráfico tiene su tabla; exportación a CSV. |
| 9 | **Alertas** | `/alertas` | Vencimiento de contratos, firmas pendientes, leads fríos o sin asignar, recordatorios de visita, rentas impagadas, documentos que caducan, disponibilidad sin revalidar y oportunidades paradas. Envío por WhatsApp en un clic y reglas configurables. |
| 10 | **Conversaciones** | `/conversaciones` | Bandeja unificada de WhatsApp, Instagram y formularios web. Bot que envía la ficha, cualifica y agenda visitas; etiquetas que guardan el chat como cliente; traspaso a una persona y simulador para probar el bot. Ver [docs/MENSAJERIA.md](docs/MENSAJERIA.md). |
| — | Panel, Coincidencias, Administración, ML CORE AI | `/`, `/clientes/coincidencias`, `/administracion` | Igual que en el original, con permisos por rol. |

Pendientes del original: Property Scout, Captación, Vista privada, Sales Guardian y Campañas de reactivación. Aparecen como «En reconstrucción».

## Leads de WhatsApp → CRM (plantilla Excel)

- **Plantilla:** `public/plantillas/plantilla-leads-ml-core.xlsx`. Se descarga desde **Leads → Descargar plantilla** y se regenera con `python scripts/plantilla_leads.py`.
- **Columnas:** las mismas 14 que ya usa el equipo (Número, Nombre, Interés, Propiedad de interés, Ocupantes, Documentación, Ingresos / actividad, Mascotas, Garantías / aval, Clasificación, Origen, Estado, Fecha de contacto, Notas), más 4 opcionales: Email, Zona de interés, Presupuesto máx. e Idioma. Tiene listas desplegables y una hoja de instrucciones.
- **Formatos aceptados:** el formato antiguo (cabeceras sin tildes, «Arriendo»), la plantilla nueva y CSV.
- **Reglas al importar:**
  - El único campo obligatorio es el **Número**.
  - El teléfono se normaliza con su prefijo; sin prefijo y con 9 cifras se asume España (+34).
  - Si el número ya existe, el lead se **actualiza**. Las celdas vacías no borran nada.
  - Si no existe, se **crea** con una tarea de «Primera respuesta» y se asigna al agente de su zona o al que menos carga tenga.
- **Exportar:** **Leads → Exportar a Excel** genera el mismo formato, así que el archivo sirve para editarlo y volver a cargarlo.

## Backend real y mensajería (desplegado; canales y bot apagados)

- **Base de datos real:** proyecto Supabase `ml-core` (región París), con las migraciones `0001`–`0006` aplicadas.
- **Servidor:** una sola función, `supabase/functions/core`, desplegada. Es la API del CRM (sesión de Supabase Auth, permisos por rol, las mismas rutas que el servidor demo) y además recibe el webhook de Meta, los formularios web y el cron de recordatorios.
- **Archivos:** las fotos van a un almacén público (las muestra la web) y los documentos a uno privado, servidos con enlaces temporales.
- **Comprobado:** 52 comprobaciones de extremo a extremo contra el servidor real (propiedades, leads, pipeline, contratos, cuotas, facturas, bot, etiquetas, permisos) y el CRM cargando y guardando en modo api. Pendiente de probar: el tramo de Meta, que necesita sus credenciales.
- **Bot:** `supabase/functions/_shared/bot.ts`. El mismo archivo corre en el servidor y en el simulador del CRM. Pruebas: `node scripts/probar-bot.ts`.
- **Todo nace apagado:** canales inactivos y bot desactivado. Requisitos y pasos de activación en [docs/MENSAJERIA.md](docs/MENSAJERIA.md).

## Conexión con la web pública

La tabla de propiedades es la misma para el CRM y la web:

- **Contrato de datos:** la web ya lee el esquema `mlcore.real-catalogue.v1` (`MariLozadaWeb/src/lib/catalog.ts`). El CRM lo genera en `src/core/catalogue.ts`.
- **Endpoint:** `GET /api/core/catalogue`. En la web basta con poner `VITE_CATALOG_URL` apuntando a esa ruta o a la vista `public_catalogue` de Supabase.
- **Qué se publica:** solo los inmuebles con autorización de comercialización y la casilla «Mostrar en la web».
- **Dirección:** la exacta y el mapa solo salen con «Publicar dirección», que requiere permiso del propietario.
- **Alquiler por habitaciones:** sale una ficha por cada habitación disponible.
- **Exportación manual:** desde **Propiedades → Catálogo web** se descarga ese mismo JSON.

## Mercado: solo España

Decisión confirmada (15/11/2026): el CRM es solo para España (Valencia y Costa Blanca), en euros y con la normativa española. Los términos de la lista de requisitos se adaptaron así:

| Término de la lista de requisitos | En el CRM |
|---|---|
| Parqueaderos | Plazas de garaje |
| Certificado de tradición | Nota simple registral |
| Arriendo | Alquiler |
| Estrato | No existe en España; no se incluye |

Los contratos se basan en la LAU 29/1994 y el Código Civil, y son **borradores que debe revisar el asesor legal** antes de usarlos.

## Estructura

```
src/
  core/        types.ts (modelo), domain.ts (reglas, etapas, campos), leads.ts (Excel),
               contracts.ts (plantillas y cuotas), automations.ts (alertas), catalogue.ts (web)
  demo/        seed.ts (datos simulados), server.ts (API simulada /api/core/*)
  lib/         api.ts (cliente demo/api), format.ts
  components/  Shell, Assistant, Modal, PropertyImage, Documents
  pages/       Dashboard, Properties(+Form), Leads, Clients, Client360, Matching,
               Operations (pipeline + agenda), Contracts, Finance, Reports, Team,
               Automations, Admin
  styles/      core.css + modules.css (portados del original), additions.css
scripts/plantilla_leads.py              genera la plantilla Excel
supabase/migrations/0001…, 0002…        esquema, seguridad por filas y vistas de la web
```

## Siguiente fase: servidor

1. ~~Crear el proyecto en Supabase y aplicar las migraciones.~~ Hecho: proyecto `ml-core`.
2. ~~Implementar la API con la misma forma que `src/demo/server.ts`.~~ Hecho: función `core`.
3. ~~Supabase Auth y Storage.~~ Hecho.
4. Automatizar los avisos con una tarea programada (cron) que calcule las alertas de `automations.ts` y las envíe por WhatsApp Business API o por un flujo de n8n.
5. Añadir firma electrónica con validez legal (Signaturit o DocuSign) y emitir las facturas conforme a Verifactu.
6. Migrar los datos de Manus (pedir la exportación al cliente) y, después, cambiar el DNS de `core.marilozada.com`. **El DNS no se toca antes de esa migración.**

## Despliegue

Es una aplicación estática (`dist/`). `public/.htaccess` sirve para Apache (IONOS): rutas de la SPA, HTTPS, cabeceras de seguridad y `noindex`.
