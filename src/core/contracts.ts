// Contratos: plantillas de borrador y calendario de rentas.
// ⚠ Las plantillas son un BORRADOR orientativo (legislación española: LAU 29/1994 y Código Civil).
// Deben revisarse por el asesor legal de la agencia antes de usarse con clientes.
import type { Contract, ContractType, Payment, Property } from "./types";
import { money } from "../lib/format";

const fmtDate = (d?: string) =>
  d ? new Date(`${d.slice(0, 10)}T12:00:00`).toLocaleDateString("es-ES", { day: "numeric", month: "long", year: "numeric" }) : "____";

export function isRental(t: ContractType) {
  return t.startsWith("Arrendamiento");
}

export function nextContractReference(contracts: Contract[], year = new Date().getFullYear()) {
  const n = contracts.filter((c) => c.reference.startsWith(`CT-${year}-`)).length + 1;
  return `CT-${year}-${String(n).padStart(4, "0")}`;
}

/** Texto completo del borrador. Las cláusulas propias se añaden al final. */
export function contractText(c: Contract, p?: Property): string {
  const unit = p?.units?.find((u) => u.id === c.unitId);
  const object = p
    ? `${unit ? `${unit.name} del inmueble` : "el inmueble"} sito en ${p.address}, ${p.municipality}${p.details?.cadastralReference ? ` (referencia catastral ${p.details.cadastralReference})` : ""}`
    : "el inmueble descrito";
  const head = [
    `${c.type.toUpperCase()}`,
    `Referencia ${c.reference}`,
    "",
    `En ${p?.municipality || "________"}, a ${fmtDate(c.createdAt)}.`,
    "",
    "REUNIDOS",
    `De una parte, ${c.ownerName || "________"}, en adelante la PROPIEDAD.`,
    `De otra parte, ${c.counterpartName || "________"}${c.counterpartId ? `, con documento ${c.counterpartId}` : ""}, en adelante ${isRental(c.type) ? "la PARTE ARRENDATARIA" : c.type.startsWith("Encargo") ? "la AGENCIA" : "la PARTE COMPRADORA"}.`,
    "Interviene Mari Lozada Real Estate como agencia intermediaria.",
    "Ambas partes se reconocen capacidad legal suficiente y",
    "",
    "ACUERDAN",
  ];
  let body: string[] = [];
  if (isRental(c.type)) {
    const seasonal = c.type === "Arrendamiento de temporada";
    body = [
      `PRIMERA. Objeto. La PROPIEDAD arrienda ${object}${c.type === "Arrendamiento de habitación" ? ", con uso compartido de las zonas comunes" : ""}, que la PARTE ARRENDATARIA destinará a ${seasonal ? "uso distinto de vivienda habitual (temporada), por el motivo que se indica en el anexo" : "vivienda habitual"}.`,
      `SEGUNDA. Duración. Desde el ${fmtDate(c.startDate)} hasta el ${fmtDate(c.endDate)}.${!seasonal && c.type === "Arrendamiento de vivienda" ? " Se aplicarán las prórrogas previstas en los artículos 9 y 10 de la LAU." : ""}${c.noticeDays ? ` Preaviso de ${c.noticeDays} días para no renovar.` : ""}`,
      `TERCERA. Renta. ${money(c.amount)} mensuales, pagaderos por adelantado antes del día ${c.paymentDay ?? 5} de cada mes mediante transferencia a la cuenta que indique la PROPIEDAD.`,
      `CUARTA. Fianza. La PARTE ARRENDATARIA entrega ${money(c.deposit ?? null)} en concepto de fianza legal, que se depositará en el organismo autonómico correspondiente.`,
      "QUINTA. Gastos y suministros. Según lo pactado en el anexo de condiciones.",
      "SEXTA. Conservación y obras. La PARTE ARRENDATARIA no podrá realizar obras sin consentimiento escrito de la PROPIEDAD.",
      "SÉPTIMA. Cesión y subarriendo. Prohibidos sin consentimiento escrito de la PROPIEDAD.",
      "OCTAVA. Certificado energético. Se entrega copia a la PARTE ARRENDATARIA.",
    ];
  } else if (c.type === "Compraventa" || c.type === "Contrato de arras") {
    body = [
      `PRIMERA. Objeto. La PROPIEDAD ${c.type === "Compraventa" ? "vende" : "se compromete a vender"} ${object}, libre de cargas, a la PARTE COMPRADORA.`,
      `SEGUNDA. Precio. ${money(c.amount)}.`,
      c.type === "Contrato de arras"
        ? `TERCERA. Arras penitenciales (art. 1454 del Código Civil). La PARTE COMPRADORA entrega ${money(c.deposit ?? null)}. Si desiste, las pierde; si desiste la PROPIEDAD, las devolverá duplicadas. La escritura pública se otorgará como máximo el ${fmtDate(c.endDate)}.`
        : `TERCERA. Escritura. Se otorgará escritura pública el ${fmtDate(c.endDate)} ante el notario que designe la PARTE COMPRADORA.`,
      "CUARTA. Gastos e impuestos. Según ley, salvo pacto en contrario.",
    ];
  } else {
    body = [
      `PRIMERA. Objeto. La PROPIEDAD encarga a Mari Lozada Real Estate la ${c.type === "Encargo de venta" ? "venta" : "comercialización en alquiler"} de ${object}.`,
      `SEGUNDA. Precio de salida. ${money(c.amount)}${c.type === "Encargo de alquiler" ? " mensuales" : ""}.`,
      `TERCERA. Duración. Desde el ${fmtDate(c.startDate)} hasta el ${fmtDate(c.endDate)}.`,
      `CUARTA. Honorarios. ${money(c.deposit ?? null)} + IVA, devengados al firmar la operación.`,
      "QUINTA. Autorización de publicidad. La PROPIEDAD autoriza la difusión del inmueble en la web de la agencia y portales. La dirección exacta solo se publicará con autorización expresa.",
    ];
  }
  const tail = [
    ...(c.clauses?.trim() ? ["", "CLÁUSULAS ADICIONALES", c.clauses.trim()] : []),
    "",
    "Y en prueba de conformidad, firman por duplicado.",
    "",
    ...c.signatures.map((s) => `${s.party}: ${s.name}${s.signedAt ? ` — firmado el ${fmtDate(s.signedAt)}` : " — ____________________"}`),
  ];
  return [...head, ...body, ...tail].join("\n");
}

/** Genera las cuotas mensuales de un contrato de alquiler (de inicio a fin, máximo 24 por adelantado). */
export function rentSchedule(c: Contract, existing: Payment[]): Omit<Payment, "id">[] {
  if (!isRental(c.type) || !c.amount || !c.startDate) return [];
  const start = new Date(`${c.startDate.slice(0, 7)}-01T12:00:00`);
  const end = c.endDate ? new Date(`${c.endDate.slice(0, 10)}T12:00:00`) : new Date(start.getFullYear() + 1, start.getMonth(), 1);
  const out: Omit<Payment, "id">[] = [];
  const have = new Set(existing.filter((p) => p.contractId === c.id).map((p) => p.period));
  for (let d = new Date(start); d <= end && out.length < 24; d.setMonth(d.getMonth() + 1)) {
    const period = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    if (have.has(period)) continue;
    out.push({ contractId: c.id, period, amount: c.amount, dueDate: `${period}-${String(c.paymentDay ?? 5).padStart(2, "0")}` });
  }
  return out;
}

export function nextInvoiceNumber(numbers: string[], year = new Date().getFullYear()) {
  const n = numbers.filter((x) => x.startsWith(`MLRE-${year}-`)).length + 1;
  return `MLRE-${year}-${String(n).padStart(4, "0")}`;
}
