# Mensajería y bot: WhatsApp, Instagram y formularios web

Estado a 16/11/2026: **todo está implementado y desplegado, con los canales y el bot apagados.** La base de datos y la función `core` están en Supabase, y el CRM tiene la bandeja y un simulador para afinar el bot. Lo único que falta son las credenciales de Meta.

## Qué hace

```
WhatsApp (Cloud API oficial) ─┐
Instagram (API oficial)      ─┼─► core/webhooks/meta ─► bot ─► CRM (lead, conversación, visita, oportunidad)
Formulario de marilozada.com ─► core/web-form ────────────────► CRM (lead, conversación, tarea)
                                                                 ▲
Agente responde desde el CRM ─► core/conversations/:id/messages ─► WhatsApp / Instagram
Cada 15 min ─► core/cron/reminders ─► plantilla «recordatorio de visita» por WhatsApp

Todo vive en una sola función de Supabase, `core`, que también es el backend del CRM.
```

1. **Recibe y guarda** cada mensaje en la bandeja **Conversaciones** del CRM, aunque el bot esté apagado.
2. **El bot responde** solo si está encendido y el chat no lo lleva una persona:
   - Da la bienvenida con vuestro texto.
   - Identifica el inmueble por la referencia o la zona. Si hay varios, pregunta cuál.
   - Envía la ficha con los datos reales del CRM. Nunca inventa: si un dato no consta, lo dice.
   - Envía vuestro formulario de 5 preguntas y entiende la respuesta, numerada o en texto libre.
   - Comprueba la compatibilidad: mascotas según la ficha y renta frente a ingresos.
   - Si encaja, propone 3 huecos libres de la agenda y **agenda la visita**.
   - Si no hay inmueble concreto, envía el formulario de búsqueda y propone hasta 3 opciones de la cartera.
3. **Todo queda en el CRM:** lead con su cualificación, oportunidad en «Visita agendada», visita en la agenda del agente con recordatorio y etiquetas en el chat.
4. **Pasa a una persona** cuando el cliente lo pide, es una compraventa, los ingresos no llegan, propone otro horario o el bot no entiende dos veces. El chat queda en modo «Persona», se crea una tarea para el agente y el bot calla.
5. **Etiqueta → cliente:** al poner en un chat la etiqueta «Cliente» o «Lead cualificado» (configurable), el contacto se guarda en el CRM. Lo hace un disparador de la base de datos, ya probado.

## Dónde está cada pieza

| Pieza | Archivo | Estado |
|---|---|---|
| Cerebro del bot (guion y reglas) | `supabase/functions/_shared/bot.ts` | Probado: `node scripts/probar-bot.ts` (7 conversaciones) |
| Tablas, seguridad y disparador | `supabase/migrations/0001…0006` | **Aplicado** en el proyecto Supabase `ml-core` (París) |
| Webhook de Meta | `supabase/functions/core/meta-webhook.ts` | **Desplegado.** Rechaza todo lo que no venga firmado por Meta |
| Formularios web | `supabase/functions/core/web-form.ts` | **Desplegado.** Responde «no conectado» hasta activar el canal |
| Respuesta del agente y simulador | `supabase/functions/core/index.ts` | **Desplegado y probado** con el simulador |
| Recordatorios | `supabase/functions/core/reminders.ts` | **Desplegado.** Necesita `CRON_SECRET` y programar el cron |
| IA opcional (entender texto libre) | `supabase/functions/_shared/ai.ts` | Desplegado, apagado |
| Bandeja y simulador en el CRM | `src/pages/Conversations.tsx` | Funciona en modo demo y en modo api |

El bot es una función pura y el mismo archivo se usa en el servidor y en el simulador del CRM. Lo que se prueba en **Conversaciones → Simular mensaje** es lo que responderá por WhatsApp.

El bot, el guardado en el CRM y la respuesta del agente están probados en el servidor real con el simulador. Lo que no se ha podido ejecutar es el tramo de Meta (recibir un webhook firmado y enviar por WhatsApp o Instagram): hay que probarlo con el número de prueba de Meta antes de conectar el número real.

## Los tres interruptores

Todo nace apagado. Para que el bot conteste a un cliente real tienen que darse las tres cosas:

1. Los secretos de Meta puestos en Supabase (la función ya está desplegada).
2. El canal activo (`channels.active = true`).
3. El bot encendido (`bot_settings.enabled = true`; en el CRM: Conversaciones → Bot y canales).

Con 1 y 2 pero sin 3, los mensajes entran en la bandeja y contesta el equipo a mano.

## Lo que hace falta para activarlo

**WhatsApp (+34 641 21 21 54)**
- Acceso de administrador al **Meta Business Manager** de la empresa, con el negocio verificado.
- Una app en developers.facebook.com con el producto WhatsApp.
- Dar de alta el número en Cloud API. Como el número ya está en la app WhatsApp Business, hay que usar el **modo coexistencia** (alta desde la propia app, escaneando un QR) para que el equipo siga usando el móvil. Si se migra sin coexistencia, el número deja de funcionar en la app.
- De ahí salen 4 datos: `WHATSAPP_PHONE_ID`, `WHATSAPP_TOKEN` (token permanente de un usuario del sistema), `META_APP_SECRET` y un `META_VERIFY_TOKEN` que elegimos nosotros.
- Enviar a aprobación las 3 plantillas de `message_templates` (recordatorio de visita, seguimiento, renovación). Meta tarda de minutos a 1-2 días.

**Instagram**
- La cuenta debe ser profesional y estar vinculada a la página de Facebook del negocio.
- Añadir el producto Instagram a la misma app: `INSTAGRAM_ACCOUNT_ID` e `INSTAGRAM_TOKEN`.

**Formularios web**
- Nada de Meta. Solo cambiar el envío del formulario en la web (ver abajo) y activar el canal `web`.

**IA (opcional)**
- Una clave de la API de Anthropic (`ANTHROPIC_API_KEY`). Usa `claude-opus-5-5` con esfuerzo bajo; se cambia con `CLAUDE_MODEL`. Solo extrae datos del mensaje, nunca redacta la respuesta. Si falla o el modelo declina, el bot sigue con sus reglas.

**IONOS** no hace falta para nada de esto: el servidor es Supabase. IONOS sigue sirviendo para alojar la web y el CRM (archivos estáticos).

## Pasos de activación

1. Supabase → Edge Functions → Secrets: añadir los secretos anteriores y `CRON_SECRET` (una cadena larga aleatoria).
2. La función `core` ya está desplegada; no hay que volver a desplegar al añadir secretos.
3. En la app de Meta → Webhooks: URL `https://sskkhexbmlwvmgeqjzhm.supabase.co/functions/v1/core/webhooks/meta`, el `META_VERIFY_TOKEN`, y suscribirse a `messages` (WhatsApp e Instagram).
4. Guardar el id del número y activar el canal:
   ```sql
   update channels set external_id = '<WHATSAPP_PHONE_ID>', active = true where kind = 'whatsapp';
   ```
5. Probar con el número de prueba de Meta: los mensajes deben aparecer en `messages` y en la bandeja.
6. Programar los recordatorios (extensiones `pg_cron` y `pg_net`):
   ```sql
   select cron.schedule('recordatorios-visita', '*/15 * * * *', $$
     select net.http_post(
       url := 'https://sskkhexbmlwvmgeqjzhm.supabase.co/functions/v1/core/cron/reminders',
       headers := jsonb_build_object('x-cron-secret', '<CRON_SECRET>')
     );
   $$);
   ```
7. Encender el bot cuando el guion esté afinado.

## Formulario de la web

La web envía un `POST` con JSON. El único cambio en `MariLozadaWeb` es `src/lib/leads.ts`:

```ts
await fetch("https://sskkhexbmlwvmgeqjzhm.supabase.co/functions/v1/core/web-form", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({
    form: "contacto",            // o "visita", "relocation", "vender"…
    name, email, phone, message,
    propertyRef: "ML-01793",     // opcional
    consent: true,               // casilla de privacidad marcada (obligatoria)
    website: "",                 // campo trampa oculto: siempre vacío
    sourceUrl: location.href,
  }),
});
```

Solo acepta peticiones desde `marilozada.com` (configurable con `WEB_FORM_ORIGINS`). Para activarlo: `update channels set active = true where kind = 'web';`

## Reglas de WhatsApp que condicionan el diseño

- **Ventana de 24 horas:** solo se puede escribir texto libre durante las 24 h siguientes al último mensaje del cliente. Fuera de ella hay que usar una plantilla aprobada. Por eso los recordatorios usan plantilla y `inbox-send` avisa al agente si la ventana está cerrada.
- **Etiquetas:** la API oficial no permite leer las etiquetas de la app del móvil. Por eso la etiqueta se pone en el chat dentro del CRM.
- **Coste:** las respuestas dentro de la ventana de 24 h son gratuitas; las plantillas se cobran por mensaje según la tarifa de Meta para España.
- **Privacidad (RGPD):** el formulario web exige consentimiento y lo registra. Conviene añadir al mensaje de bienvenida un enlace a la política de privacidad.

## Afinar el bot

- **Textos y horario:** CRM → Conversaciones → Bot y canales.
- **Qué puede decir de cada piso:** la ficha de la propiedad. Dos campos nuevos lo alimentan: «Admite mascotas» y «Requisitos para el inquilino».
- **Guion y reglas:** `supabase/functions/_shared/bot.ts`. Tras cada cambio: `node scripts/probar-bot.ts` y probar en el simulador.

## ¿Y n8n?

No es necesario: las funciones de Supabase hacen el trabajo y no hay un servidor más que mantener. Si se quiere usar n8n para flujos extra (avisar por Slack, pasar leads a una hoja de cálculo), basta con un «Database Webhook» de Supabase sobre la tabla `messages` o `contacts` que llame al webhook de n8n. Para eso n8n tiene que estar en un servidor accesible desde internet; el alojamiento web de IONOS no sirve para ejecutarlo.
