import { Building2 } from "lucide-react";
import type { Property } from "../core/types";

/** Portada de la propiedad o marcador «Fotografía pendiente» (como el original). */
export function PropertyImage({ property, className }: { property: Property; className?: string }) {
  const cover = property.media.find((m) => m.cover && m.type.startsWith("image/")) ?? property.media.find((m) => m.type.startsWith("image/"));
  if (cover) return <img className={className} src={cover.url} alt={property.title} loading="lazy" />;
  const expected = Number(property.details?.photosExpected) || 0;
  return (
    <div className={`property-placeholder ${className ?? ""}`}>
      <Building2 size={32} strokeWidth={1} />
      <span>FOTOGRAFÍA PENDIENTE</span>
      {expected > 0 && <span>{expected} FOTOS POR SUBIR</span>}
    </div>
  );
}
