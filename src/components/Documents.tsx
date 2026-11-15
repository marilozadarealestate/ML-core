import { useState } from "react";
import { FileText, Loader2, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
import { useCore } from "../core/context";
import { DOCUMENT_KINDS } from "../core/domain";
import type { DocFile, DocumentKind } from "../core/types";
import { DATA_MODE } from "../lib/api";
import { shortDate, todayMadrid } from "../lib/format";

const MAX_DEMO_BYTES = 1.5 * 1024 * 1024;

const readAsDataUrl = (f: File) =>
  new Promise<string>((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result));
    r.onerror = () => rej(r.error);
    r.readAsDataURL(f);
  });

/** Lista de documentos legales (escritura, nota simple, certificados, contratos…) con subida y caducidad. */
export function DocumentList({ docs, canEdit, onChange }: { docs: DocFile[]; canEdit: boolean; onChange: (docs: DocFile[]) => void }) {
  const { session } = useCore();
  const [kind, setKind] = useState<DocumentKind>("Escritura");
  const [expires, setExpires] = useState("");
  const [busy, setBusy] = useState(false);
  const today = todayMadrid();

  const add = async (files: FileList | null) => {
    if (!files?.length) return;
    setBusy(true);
    try {
      const added: DocFile[] = [];
      for (const f of Array.from(files)) {
        if (DATA_MODE === "demo" && f.size > MAX_DEMO_BYTES) {
          toast.error(`${f.name}: en la demo el máximo es 1,5 MB por archivo.`);
          continue;
        }
        added.push({
          id: `doc-${crypto.randomUUID()}`,
          kind,
          name: f.name,
          url: await readAsDataUrl(f),
          size: f.size,
          expiresAt: expires || undefined,
          uploadedAt: new Date().toISOString(),
          uploadedBy: session?.user.name ?? "",
        });
      }
      if (added.length) onChange([...docs, ...added]);
      setExpires("");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="doc-list">
      {docs.length ? (
        <ul>
          {docs.map((d) => {
            const expired = d.expiresAt && d.expiresAt < today;
            return (
              <li key={d.id}>
                <FileText size={16} />
                <div>
                  {d.url ? (
                    <a className="text-link" href={d.url} download={d.name} target="_blank" rel="noreferrer">
                      {d.name}
                    </a>
                  ) : (
                    <span>{d.name}</span>
                  )}
                  <small className="muted d-block">
                    {d.kind} · {shortDate(d.uploadedAt)}
                    {d.expiresAt && <span className={expired ? "field-error" : ""}> · caduca {shortDate(d.expiresAt)}</span>}
                    {!d.url && " · pendiente de subir"}
                  </small>
                </div>
                {canEdit && (
                  <button className="icon-button" aria-label={`Quitar ${d.name}`} onClick={() => onChange(docs.filter((x) => x.id !== d.id))}>
                    <Trash2 size={14} />
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="muted">Sin documentos.</p>
      )}
      {canEdit && (
        <div className="doc-upload">
          <select aria-label="Tipo de documento" value={kind} onChange={(e) => setKind(e.target.value as DocumentKind)}>
            {DOCUMENT_KINDS.map((k) => (
              <option key={k}>{k}</option>
            ))}
          </select>
          <input type="date" aria-label="Caduca el (opcional)" title="Caduca el (opcional)" value={expires} onChange={(e) => setExpires(e.target.value)} />
          <label className="btn btn-secondary btn-small">
            {busy ? <Loader2 size={14} className="spin" /> : <Upload size={14} />}
            Subir
            <input className="sr-only" type="file" accept=".pdf,image/*,.doc,.docx" multiple onChange={(e) => add(e.target.files)} />
          </label>
        </div>
      )}
    </div>
  );
}
