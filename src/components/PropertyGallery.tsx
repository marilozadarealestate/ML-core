import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, Film, Images, Maximize2, X } from "lucide-react";
import type { Property } from "../core/types";
import { PropertyImage } from "./PropertyImage";

/** Galería de la ficha: portada primero, contador de fotos, flechas y visor a pantalla completa. */
export function PropertyGallery({ property }: { property: Property }) {
  // Fotos (portada primero) y después los vídeos.
  const photos = [
    ...property.media.filter((m) => m.type.startsWith("image/")).sort((a, b) => Number(!!b.cover) - Number(!!a.cover)),
    ...property.media.filter((m) => m.type.startsWith("video/")),
  ];
  const videos = photos.filter((m) => m.type.startsWith("video/")).length;
  const show = (m: (typeof photos)[number], className: string, alt: string, onClick?: (e: React.MouseEvent) => void) =>
    m.type.startsWith("video/") ? (
      <video key={m.id} className={className} src={m.url} poster={m.poster} controls autoPlay muted loop playsInline onClick={onClick} />
    ) : (
      <img className={className} src={m.url} alt={alt} onClick={onClick} />
    );
  const [i, setI] = useState(0);
  const [full, setFull] = useState(false);
  const n = photos.length;
  const go = (d: number) => setI((x) => (x + d + n) % n);

  useEffect(() => {
    if (!full) return;
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") setFull(false);
      if (e.key === "ArrowRight") setI((x) => (x + 1) % n);
      if (e.key === "ArrowLeft") setI((x) => (x - 1 + n) % n);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [full, n]);

  if (!n) return <PropertyImage property={property} className="property-image property-image-large" />;
  const photo = photos[Math.min(i, n - 1)];
  return (
    <div className="property-gallery">
      {show(photo, "property-image property-image-large", `${property.title} · foto ${i + 1} de ${n}`)}
      <span className="gallery-count" aria-label={`${n - videos} fotos y ${videos} vídeos`}>
        <Images size={14} aria-hidden="true" /> {n - videos}
        {videos > 0 && <> · <Film size={14} aria-hidden="true" /> {videos}</>}
      </span>
      {photo.restricted && <span className="gallery-internal">SOLO INTERNA</span>}
      <button type="button" className="gallery-zoom icon-button" aria-label="Ver a pantalla completa" onClick={() => setFull(true)}>
        <Maximize2 size={15} />
      </button>
      {n > 1 && (
        <>
          <button type="button" className="gallery-nav prev icon-button" aria-label="Foto anterior" onClick={() => go(-1)}>
            <ChevronLeft size={18} />
          </button>
          <button type="button" className="gallery-nav next icon-button" aria-label="Foto siguiente" onClick={() => go(1)}>
            <ChevronRight size={18} />
          </button>
          <span className="gallery-position">
            {i + 1} / {n}
          </span>
        </>
      )}
      {full && (
        <div className="gallery-lightbox" role="dialog" aria-modal="true" aria-label={`Fotos de ${property.title}`} onClick={() => setFull(false)}>
          {show(photo, "", `${property.title} · foto ${i + 1} de ${n}`, (e) => e.stopPropagation())}
          <button type="button" className="gallery-close icon-button" aria-label="Cerrar" onClick={() => setFull(false)}>
            <X size={18} />
          </button>
          {n > 1 && (
            <>
              <button type="button" className="gallery-nav prev icon-button" aria-label="Foto anterior" onClick={(e) => (e.stopPropagation(), go(-1))}>
                <ChevronLeft size={22} />
              </button>
              <button type="button" className="gallery-nav next icon-button" aria-label="Foto siguiente" onClick={(e) => (e.stopPropagation(), go(1))}>
                <ChevronRight size={22} />
              </button>
            </>
          )}
          <span className="gallery-position">
            {i + 1} / {n}
          </span>
        </div>
      )}
    </div>
  );
}
