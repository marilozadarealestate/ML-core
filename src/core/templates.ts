// Plantillas de mensajes (WhatsApp, email): texto con variables entre llaves.
import type { Contact, MessageTemplate, Property, User } from "./types";
import { money } from "../lib/format";

export const TEMPLATE_VARIABLES: [string, string][] = [
  ["{nombre}", "Nombre del cliente"],
  ["{agente}", "Tu nombre"],
  ["{referencia}", "Referencia de la propiedad"],
  ["{titulo}", "Título de la propiedad"],
  ["{precio}", "Precio (con /mes si es alquiler)"],
  ["{zona}", "Zona y municipio"],
  ["{fecha}", "Fecha que escribas al enviar"],
];

/** Plantillas de partida; se editan en Alertas → Plantillas de mensajes. */
export const DEFAULT_TEMPLATES: MessageTemplate[] = [
  {
    id: "tpl-propuesta",
    name: "Propuesta de propiedad",
    category: "Cliente",
    text: "Hola {nombre}, soy {agente} de Mari Lozada Real Estate. Te comparto una propiedad que encaja con lo que buscas: {titulo} ({referencia}) en {zona}, {precio}. ¿Te gustaría verla?",
  },
  {
    id: "tpl-visita",
    name: "Confirmar visita",
    category: "Cliente",
    text: "Hola {nombre}, te confirmo la visita a {titulo} ({referencia}) el {fecha}. Si necesitas cambiarla, escríbeme por aquí. Un saludo, {agente}.",
  },
  {
    id: "tpl-tras-visita",
    name: "Seguimiento tras la visita",
    category: "Cliente",
    text: "Hola {nombre}, ¿qué te pareció {titulo}? Si te encaja, preparamos la documentación; si no, te propongo otras opciones. {agente}",
  },
  {
    id: "tpl-documentacion",
    name: "Documentación para alquilar",
    category: "Cliente",
    text: "Hola {nombre}, para avanzar con {titulo} ({referencia}) necesitamos: DNI o NIE, justificante de ingresos de los últimos 3 meses y contrato de trabajo. Puedes enviarlo por aquí. {agente}",
  },
  {
    id: "tpl-propietario",
    name: "Propietario: primer contacto",
    category: "Propietario",
    text: "Hola {nombre}, soy {agente} de Mari Lozada Real Estate. Tenemos clientes buscando en {zona}. ¿Te parece si te llamo y te cuento cómo trabajamos?",
  },
];

export function renderTemplate(text: string, ctx: { contact?: Pick<Contact, "name">; property?: Property; user?: Pick<User, "name">; date?: string }) {
  const p = ctx.property;
  const price = p?.price != null ? `${money(p.price)}${p.operation !== "Venta" ? "/mes" : ""}` : "precio a consultar";
  const values: Record<string, string> = {
    "{nombre}": ctx.contact?.name.split(" ")[0] ?? "",
    "{agente}": ctx.user?.name ?? "",
    "{referencia}": p?.reference ?? "",
    "{titulo}": p?.title ?? "",
    "{precio}": p ? price : "",
    "{zona}": p ? [p.zone, p.municipality].filter(Boolean).join(", ") : "",
    "{fecha}": ctx.date ?? "{fecha}",
  };
  return text.replace(/\{[a-z]+\}/g, (m) => values[m] ?? m).replace(/ {2,}/g, " ");
}
