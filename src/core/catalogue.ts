// Conexión CRM → web pública. Genera el catálogo con el mismo esquema que ya consume la web
// (mlcore.real-catalogue.v1, ver MariLozadaWeb/src/lib/catalog.ts). La web solo tiene que
// apuntar VITE_CATALOG_URL a GET /api/core/catalogue (o a la vista public_catalogue de Supabase).
// Reglas: solo inmuebles autorizados (approvedForMarketing + publishOnWeb), sin archivar, y
// dirección exacta solo si publishAddress. Alquiler por habitaciones: una ficha por habitación libre.
import type { Property } from "./types";

const slugify = (v: string) =>
  v.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");

export function toCatalogue(properties: Property[]) {
  const items = properties
    .filter((p) => !p.archivedAt && p.details?.market !== "Off market" && p.approvedForMarketing && p.publishOnWeb !== false && ["Disponible", "Reservada"].includes(p.status))
    .flatMap((p) => {
      const base = {
        officialReference: p.reference.replace(/^ML-/, ""),
        description: p.description,
        municipality: p.municipality,
        zone: p.zone,
        operation: p.operation,
        typology: p.typology ?? "",
        bathrooms: p.bathrooms,
        features: p.features,
        media: p.media.filter((m) => m.type.startsWith("image/") && !m.restricted).map((m) => ({ id: m.id, url: m.url })),
        publishAddress: !!p.publishAddress,
        address: p.publishAddress ? p.address : undefined,
        postalCode: p.details?.postalCode ? String(p.details.postalCode) : undefined,
        province: p.details?.province ? String(p.details.province) : undefined,
        mapPoint: p.publishAddress ? p.mapPoint : undefined,
        pricePeriod: p.operation === "Venta" ? undefined : ("month" as const),
        source: { crm: "ml-core", propertyId: p.id },
      };
      const rooms = (p.units ?? []).filter((u) => u.status === "Disponible");
      if (p.rentalMode !== "Completo" && rooms.length)
        return rooms.map((u) => ({
          ...base,
          id: `${p.id}-${u.id}`,
          slug: slugify(`${u.name} ${p.title} ${p.reference}`),
          title: `${u.name} · ${p.title}`,
          price: u.price,
          bedrooms: u.kind === "Habitación" ? 1 : p.bedrooms,
          area: u.area,
          availability: "Disponible",
          typology: u.kind === "Habitación" ? "Habitación" : base.typology,
        }));
      return [
        {
          ...base,
          id: p.id,
          slug: slugify(`${p.title} ${p.municipality} ${p.reference}`),
          title: p.title,
          price: p.price,
          bedrooms: p.bedrooms,
          area: p.area,
          availability: p.status,
        },
      ];
    });
  return { schemaVersion: "mlcore.real-catalogue.v1", inventoryKind: "crm", environment: "demo", properties: items };
}
