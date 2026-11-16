// Prueba rápida del guion del bot sin WhatsApp:  node scripts/probar-bot.ts
// Reproduce conversaciones de ejemplo y comprueba las decisiones clave.
import { runBot, suggestSlots, type BotProperty, type BotState } from "../supabase/functions/_shared/bot.ts";

const now = new Date("2026-11-16T10:00:00Z"); // lunes, en horario
const properties: BotProperty[] = [
  { id: "p1", reference: "ML-0900", title: "Piso en Jesús", zone: "La Raiosa", municipality: "València", typology: "Piso", operation: "Alquiler", status: "Disponible", price: 900, bedrooms: 2, bathrooms: 1, area: 90, features: ["Ascensor", "Amueblado"], description: "Vivienda reformada y lista para entrar a vivir.", availability: "Desde el 15 de septiembre", petsAllowed: false, requirements: "Solvencia demostrable + seguro de impago obligatorio" },
  { id: "p2", reference: "ML-01793", title: "Piso en El Arenal", zone: "El Arenal", municipality: "Jávea/Xàbia", typology: "Piso", operation: "Alquiler", status: "Disponible", price: 1000, bedrooms: 2, bathrooms: 2, area: 100, features: ["Terraza"], description: "A un paseo de la playa.", petsAllowed: true },
  { id: "p3", reference: "ML-1075", title: "Piso en El Arenal", zone: "El Arenal", municipality: "Jávea/Xàbia", typology: "Piso", operation: "Alquiler", status: "Disponible", price: 950, bedrooms: 2, bathrooms: 1, area: 80, features: [], description: "Calle tranquila cerca del mar." },
];
const slots = suggestSlots([], undefined, now);

let failures = 0;
function chat(title: string, messages: string[], check: (log: { actions: string[]; state: BotState; last: string }) => string | null) {
  let state: BotState | undefined;
  const actions: string[] = [];
  let last = "";
  console.log(`\n=== ${title} ===`);
  for (const text of messages) {
    console.log(`\n👤 ${text.replace(/\n/g, " ⏎ ")}`);
    const r = runBot({ text, now, state, properties, slots });
    state = r.state;
    for (const reply of r.replies) console.log(`🤖 ${reply.split("\n")[0].slice(0, 110)}${reply.includes("\n") ? " […]" : ""}`);
    for (const a of r.actions) {
      actions.push(a.type === "handoff" ? `handoff:${a.reason}` : a.type === "label" ? `label:${a.label}` : a.type);
      console.log(`   ⚙ ${JSON.stringify(a).slice(0, 150)}`);
    }
    last = r.replies.at(-1) ?? "";
  }
  const error = check({ actions, state: state!, last });
  console.log(error ? `❌ ${error}` : "✅ correcto");
  if (error) failures++;
}

chat(
  "Ejemplo real del documento: dos amigas, piso de Jesús",
  [
    "Hola, me interesa el piso de La Raiosa",
    "Te comento. Tengo realmente dos opciones para compartir aunque preferentemente seria con mi actual compi.\n1. Dos adultos (amigas)\n2. Ambas NIE (ambas argentinas; yo tengo pasaporte de la UE)\n3. Ambas con trabajo estable (yo en Octopus Energy y mi compi en cafetería). Actualmente unos 2300€\n4. Sin mascotas\n5. Tenemos contrato laboral en blanco por tiempo indefinido",
    "la 2",
  ],
  ({ actions, state }) =>
    state.step !== "agendado" ? `debería terminar agendado y está en ${state.step}` : !actions.includes("schedule_visit") ? "falta agendar la visita" : state.data.pets !== "No" ? "mascotas mal leído" : state.data.incomeAmount !== 2300 ? `ingresos mal leídos: ${state.data.incomeAmount}` : state.data.rating !== "Alta" ? `clasificación ${state.data.rating}` : null,
);

chat(
  "Con perro en un piso que no admite mascotas",
  ["Buenas, info del ML-0900", "Somos una pareja, DNI los dos, yo trabajo con contrato indefinido y gano 2800 euros. Tenemos un perro pequeño."],
  ({ state, actions }) => (state.step !== "descartado" ? `debería descartar y está en ${state.step}` : !actions.includes("label:No encaja") ? "falta la etiqueta" : null),
);

chat(
  "Ingresos justos: lo revisa una persona",
  ["hola, el piso de la raiosa sigue disponible?", "1. Yo sola 2. DNI 3. Camarera, 1400€ 4. No tengo mascotas 5. Contrato temporal"],
  ({ state, actions }) => (state.step !== "humano" ? `debería pasar a humano y está en ${state.step}` : !actions.some((a) => a.startsWith("handoff:Perfil a revisar")) ? "motivo de traspaso incorrecto" : null),
);

chat("Dos pisos en la misma zona: pregunta cuál", ["Hola! Vi un piso en El Arenal", "el segundo"], ({ state }) => (state.step !== "cualificando" || state.propertyId !== "p3" ? `no eligió el segundo: ${state.step} ${state.propertyId}` : null));

chat("Búsqueda general con presupuesto", ["Hola, busco piso de alquiler de 2 habitaciones, hasta 950 euros"], ({ state, last }) => (state.step !== "eligiendo" ? `debería proponer opciones: ${state.step}` : last.includes("ML-01793") ? "propuso un piso por encima del presupuesto" : null));

chat("Pide una persona", ["Hola, quiero hablar con un agente por favor", "¿hola?"], ({ state, actions }) => (state.step !== "humano" || actions.length !== 1 ? "debería traspasar una vez y callar" : null));

chat("Saludo sin más: envía el formulario de búsqueda", ["Hola buenas tardes"], ({ state }) => (state.step !== "perfilando" ? `paso ${state.step}` : null));

console.log(`\nHuecos propuestos: ${slots.join(" | ")}`);
console.log(failures ? `\n${failures} conversaciones fallan.` : "\nTodas las conversaciones de prueba pasan.");
process.exit(failures ? 1 : 0);
