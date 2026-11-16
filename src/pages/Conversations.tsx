import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Link, useSearch } from "wouter";
import { Bot, Camera, FlaskConical, Globe, MessageCircle, Search, Send, Settings2, Tag, User, X } from "lucide-react";
import { useAction, useCore } from "../core/context";
import type { BotSettings, ChannelKind, Conversation } from "../core/types";
import { Modal } from "../components/Modal";
import { api } from "../lib/api";
import { formatDate, normalize, shortDate } from "../lib/format";

const CHANNEL: Record<ChannelKind, { label: string; icon: typeof Globe }> = {
  whatsapp: { label: "WhatsApp", icon: MessageCircle },
  instagram: { label: "Instagram", icon: Camera },
  web: { label: "Web", icon: Globe },
};
const QUICK_LABELS = ["Cliente", "Lead cualificado", "Visita agendada", "No encaja", "Propietario", "Seguimiento"];
const time = (iso: string) => new Date(iso).toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" });

/** Bandeja unificada: WhatsApp, Instagram y formularios web en un solo lugar, ligados al CRM. */
export function Conversations() {
  const { state, can } = useCore();
  const { busy, run } = useAction();
  const search = useSearch();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [channel, setChannel] = useState<ChannelKind | "all">("all");
  const [filter, setFilter] = useState<"todas" | "sin-leer" | "bot" | "humano" | "cerradas">("todas");
  const [q, setQ] = useState("");
  const [draft, setDraft] = useState("");
  const [label, setLabel] = useState("");
  const [simulator, setSimulator] = useState(false);
  const [settings, setSettings] = useState(false);
  const end = useRef<HTMLDivElement>(null);

  const list = useMemo(() => {
    const n = normalize(q);
    return (state?.conversations ?? [])
      .filter(
        (c) =>
          (channel === "all" || c.channel === channel) &&
          (filter === "cerradas" ? c.status === "Cerrada" : c.status !== "Cerrada") &&
          (filter !== "sin-leer" || c.unread > 0) &&
          (filter !== "bot" || c.mode === "bot") &&
          (filter !== "humano" || c.mode === "humano") &&
          (!n || normalize([c.displayName, c.externalUserId, c.labels.join(" "), c.messages.at(-1)?.body ?? ""].join(" ")).includes(n)),
      )
      .sort((a, b) => Date.parse(b.lastMessageAt) - Date.parse(a.lastMessageAt));
  }, [state, channel, filter, q]);

  useEffect(() => {
    const id = new URLSearchParams(search).get("chat");
    if (id) setSelectedId(id);
  }, [search]);

  const cv = state?.conversations.find((c) => c.id === selectedId) ?? null;
  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [cv?.messages.length, selectedId]);

  if (!state) return null;
  const canReply = can("manageContacts") || can("edit");
  const contact = state.contacts.find((c) => c.id === cv?.contactId);
  const property = state.properties.find((p) => p.id === cv?.propertyId);
  const userName = (id?: string) => state.users.find((u) => u.id === id)?.name ?? "Sin asignar";
  const patch = (c: Conversation, body: Partial<Conversation>, msg?: string) => run("chat", () => api(`/conversations/${c.id}`, "PATCH", body), msg);

  const open = (c: Conversation) => {
    setSelectedId(c.id);
    if (c.unread && canReply) void api(`/conversations/${c.id}`, "PATCH", { unread: 0 }).catch(() => {});
  };
  const send = async (e: FormEvent) => {
    e.preventDefault();
    if (!cv || !draft.trim()) return;
    const ok = await run("send", () => api(`/conversations/${cv.id}/messages`, "POST", { text: draft }));
    if (ok) setDraft("");
  };
  const addLabel = (l: string) => {
    if (!cv || !l.trim() || cv.labels.includes(l.trim())) return;
    const saves = state.bot.saveLabels.includes(l.trim()) && !cv.contactId;
    void patch(cv, { labels: [...cv.labels, l.trim()] }, saves ? "Etiqueta puesta: el contacto se ha guardado como cliente en el CRM." : "Etiqueta añadida.");
    setLabel("");
  };
  const unread = state.conversations.reduce((a, c) => a + c.unread, 0);
  const live = state.bot.channels.filter((c) => c.active).length;

  return (
    <div className="crm-page inbox-page">
      <header className="page-head">
        <div>
          <span className="eyebrow">ATC INBOX · MENSAJERÍA UNIFICADA</span>
          <h1>Conversaciones</h1>
          <p className="muted">WhatsApp, Instagram y los formularios de la web en una sola bandeja. Cada chat queda ligado a su lead.</p>
        </div>
        <div className="crm-header-actions">
          <span className={`badge ${state.bot.enabled ? "status-confirmed" : "status-pending"}`}>
            <Bot size={13} /> Bot {state.bot.enabled ? "encendido" : "apagado"} · {live}/3 canales conectados
          </span>
          <button className="btn btn-secondary" onClick={() => setSimulator(true)}>
            <FlaskConical size={16} />
            Simular mensaje
          </button>
          {(can("manageUsers") || can("confidential")) && (
            <button className="btn btn-secondary" onClick={() => setSettings(true)}>
              <Settings2 size={16} />
              Bot y canales
            </button>
          )}
        </div>
      </header>

      <div className={`inbox ${cv ? "has-chat" : ""}`}>
        <aside className="inbox-list panel">
          <label className="search-field">
            <Search size={16} />
            <span className="sr-only">Buscar chats</span>
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nombre, número o etiqueta" />
          </label>
          <div className="inbox-filters">
            {(["all", "whatsapp", "instagram", "web"] as const).map((c) => (
              <button key={c} className={`chip ${channel === c ? "active" : ""}`} onClick={() => setChannel(c)}>
                {c === "all" ? "Todos" : CHANNEL[c].label}
              </button>
            ))}
          </div>
          <div className="inbox-filters">
            {(
              [
                ["todas", "Abiertas"],
                ["sin-leer", `Sin leer${unread ? ` (${unread})` : ""}`],
                ["bot", "Bot"],
                ["humano", "Persona"],
                ["cerradas", "Cerradas"],
              ] as const
            ).map(([id, text]) => (
              <button key={id} className={`chip ${filter === id ? "active" : ""}`} onClick={() => setFilter(id)}>
                {text}
              </button>
            ))}
          </div>
          <ul>
            {list.map((c) => {
              const Icon = CHANNEL[c.channel].icon;
              const last = c.messages.at(-1);
              return (
                <li key={c.id}>
                  <button className={`inbox-item ${c.id === selectedId ? "active" : ""}`} onClick={() => open(c)}>
                    <span className="inbox-channel" title={CHANNEL[c.channel].label}>
                      <Icon size={15} />
                    </span>
                    <span className="inbox-item-body">
                      <span className="row between">
                        <strong>{c.displayName}</strong>
                        <small className="muted">{shortDate(c.lastMessageAt)}</small>
                      </span>
                      <span className="inbox-preview">{last ? `${last.author === "contacto" ? "" : last.author === "bot" ? "Bot: " : last.author === "agente" ? "Tú: " : ""}${last.body}` : ""}</span>
                      <span className="inbox-tags">
                        <span className="badge">{c.mode === "bot" ? "Bot" : "Persona"}</span>
                        {c.labels.slice(0, 2).map((l) => (
                          <span key={l} className="badge">
                            {l}
                          </span>
                        ))}
                        {!!c.unread && <span className="inbox-unread">{c.unread}</span>}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
            {!list.length && <li className="muted inbox-empty">No hay conversaciones con estos filtros.</li>}
          </ul>
        </aside>

        <section className="inbox-thread panel">
          {cv ? (
            <>
              <header className="inbox-thread-head">
                <button className="icon-button inbox-back" aria-label="Volver a la lista" onClick={() => setSelectedId(null)}>
                  <X size={18} />
                </button>
                <div>
                  <strong>{cv.displayName}</strong>
                  <small className="muted d-block">
                    {CHANNEL[cv.channel].label} · {cv.externalUserId} · {cv.status}
                  </small>
                </div>
                {canReply && (
                  <div className="row">
                    <button className="btn btn-secondary btn-small" disabled={!!busy} onClick={() => patch(cv, { mode: cv.mode === "bot" ? "humano" : "bot" }, cv.mode === "bot" ? "Ahora lo llevas tú: el bot no responderá." : "Chat devuelto al bot.")}>
                      {cv.mode === "bot" ? <User size={14} /> : <Bot size={14} />}
                      {cv.mode === "bot" ? "Tomar el control" : "Devolver al bot"}
                    </button>
                    <button className="btn btn-secondary btn-small" disabled={!!busy} onClick={() => patch(cv, { status: cv.status === "Cerrada" ? "Abierta" : "Cerrada" }, cv.status === "Cerrada" ? "Chat reabierto." : "Chat cerrado.")}>
                      {cv.status === "Cerrada" ? "Reabrir" : "Cerrar"}
                    </button>
                  </div>
                )}
              </header>
              <div className="inbox-messages" aria-live="polite">
                {cv.messages.map((m) =>
                  m.author === "sistema" ? (
                    <p key={m.id} className="msg-system">
                      {m.body} · {time(m.at)}
                    </p>
                  ) : (
                    <div key={m.id} className={`msg msg-${m.direction} msg-${m.author}`}>
                      <span className="msg-author">{m.author === "bot" ? "Bot" : m.author === "agente" ? (m.userName ?? "Agente") : cv.displayName}</span>
                      <p>{m.body}</p>
                      <small>
                        {time(m.at)}
                        {m.status === "failed" ? " · no enviado" : ""}
                      </small>
                    </div>
                  ),
                )}
                <div ref={end} />
              </div>
              {canReply ? (
                <form className="inbox-composer" onSubmit={send}>
                  <textarea
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    rows={2}
                    placeholder={cv.mode === "bot" ? "Al escribir tomas el control y el bot deja de responder…" : "Escribe tu respuesta…"}
                    aria-label="Respuesta"
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) void send(e);
                    }}
                  />
                  <button className="btn btn-primary" disabled={!!busy || !draft.trim()}>
                    <Send size={16} />
                    Enviar
                  </button>
                </form>
              ) : (
                <p className="muted inbox-empty">Solo lectura: no tienes permiso para responder.</p>
              )}
            </>
          ) : (
            <div className="empty-state">
              <MessageCircle />
              <p>Elige una conversación, o pulsa «Simular mensaje» para probar el bot.</p>
            </div>
          )}
        </section>

        {cv && (
          <aside className="inbox-side panel">
            <span className="eyebrow">EN EL CRM</span>
            {contact ? (
              <>
                <Link className="crm-contact-link" href={`/clientes/360/${contact.id}`}>
                  <strong>{contact.name}</strong>
                  <span className="muted">
                    {contact.status} · {contact.kind}
                  </span>
                </Link>
                <dl className="crm-fact-list">
                  {(
                    [
                      ["Clasificación", contact.qualification?.rating],
                      ["Interés", contact.qualification?.propertyOfInterest ?? contact.qualification?.interest],
                      ["Ocupantes", contact.qualification?.occupants],
                      ["Ingresos", contact.qualification?.income],
                      ["Mascotas", contact.qualification?.pets],
                      ["Garantías", contact.qualification?.guarantees],
                      ["Agente", userName(contact.assignedTo)],
                    ] as [string, string | undefined][]
                  )
                    .filter(([, v]) => v)
                    .map(([k, v]) => (
                      <div key={k}>
                        <dt>{k}</dt>
                        <dd>{v}</dd>
                      </div>
                    ))}
                </dl>
              </>
            ) : (
              <p className="muted small">
                Este chat aún no es un contacto del CRM. Se guardará al poner una de estas etiquetas: <strong>{state.bot.saveLabels.join(", ")}</strong>, o cuando el bot lo cualifique.
              </p>
            )}
            {property && (
              <p className="small">
                Inmueble: <Link href={`/propiedades?seleccionar=${property.id}`}>{property.reference} · {property.title}</Link>
              </p>
            )}
            <span className="eyebrow">
              <Tag size={11} /> ETIQUETAS
            </span>
            <div className="inbox-tags">
              {cv.labels.map((l) => (
                <span key={l} className="badge">
                  {l}
                  {canReply && (
                    <button className="tag-x" aria-label={`Quitar ${l}`} onClick={() => patch(cv, { labels: cv.labels.filter((x) => x !== l) })}>
                      ×
                    </button>
                  )}
                </span>
              ))}
              {!cv.labels.length && <span className="muted small">Sin etiquetas.</span>}
            </div>
            {canReply && (
              <>
                <div className="inbox-tags">
                  {QUICK_LABELS.filter((l) => !cv.labels.includes(l)).map((l) => (
                    <button key={l} className="chip" onClick={() => addLabel(l)}>
                      + {l}
                    </button>
                  ))}
                </div>
                <form
                  className="row"
                  onSubmit={(e) => {
                    e.preventDefault();
                    addLabel(label);
                  }}
                >
                  <input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Otra etiqueta" aria-label="Nueva etiqueta" />
                  <button className="btn btn-secondary btn-small" disabled={!label.trim()}>
                    Añadir
                  </button>
                </form>
                <label className="field">
                  Agente del chat
                  <select value={cv.assignedTo ?? ""} onChange={(e) => patch(cv, { assignedTo: e.target.value || undefined }, "Chat asignado.")}>
                    <option value="">Sin asignar</option>
                    {state.users.filter((u) => u.active).map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.name}
                      </option>
                    ))}
                  </select>
                </label>
              </>
            )}
            <p className="muted small">Iniciado el {formatDate(cv.messages[0]?.at)}.</p>
          </aside>
        )}
      </div>

      {simulator && <Simulator onClose={() => setSimulator(false)} onOpen={setSelectedId} />}
      {settings && <BotSettingsEditor bot={state.bot} onClose={() => setSettings(false)} />}
    </div>
  );
}

/** Prueba el bot escribiendo como si fueras un cliente. Nada sale a WhatsApp: todo ocurre en el CRM. */
function Simulator({ onClose, onOpen }: { onClose: () => void; onOpen: (id: string) => void }) {
  const { state } = useCore();
  const { busy, run } = useAction();
  const [channel, setChannel] = useState<ChannelKind>("whatsapp");
  const [from, setFrom] = useState("+34 600 111 222");
  const [name, setName] = useState("Cliente de prueba");
  const [text, setText] = useState("");
  const [chatId, setChatId] = useState<string | null>(null);
  const cv = state?.conversations.find((c) => c.id === chatId);
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // Con llaves: scrollIntoView puede devolver una promesa y un efecto no debe devolverla.
    end.current?.scrollIntoView({ block: "end" });
  }, [cv?.messages.length]);

  const sendAs = async (message: string) => {
    if (!message.trim()) return;
    await run("sim", async () => {
      const r = await api<Conversation>("/conversations/simulate", "POST", { channel, from: channel === "whatsapp" ? from.replace(/\D/g, "") : from, name, text: message, runBot: true });
      setChatId(r.id);
    });
    setText("");
  };
  const examples = [
    "Hola, me interesa el piso de El Arenal",
    "1. Dos adultos (pareja)\n2. DNI y NIE\n3. Trabajo estable, unos 3200€ entre los dos\n4. Sin mascotas\n5. Contrato indefinido",
    "la 1",
    "Busco piso de 2 habitaciones en València hasta 1700 euros",
    "Quiero hablar con una persona",
  ];

  return (
    <Modal eyebrow="SIMULADOR · NADA SE ENVÍA A WHATSAPP" title="Probar el bot" onClose={onClose}>
      <div className="form-grid">
        <label className="field">
          Canal
          <select value={channel} onChange={(e) => setChannel(e.target.value as ChannelKind)} disabled={!!chatId}>
            <option value="whatsapp">WhatsApp</option>
            <option value="instagram">Instagram</option>
            <option value="web">Formulario web</option>
          </select>
        </label>
        <label className="field">
          {channel === "whatsapp" ? "Número del cliente" : channel === "instagram" ? "Usuario" : "Email"}
          <input value={from} onChange={(e) => setFrom(e.target.value)} disabled={!!chatId} />
        </label>
        <label className="field">
          Nombre que muestra
          <input value={name} onChange={(e) => setName(e.target.value)} disabled={!!chatId} />
        </label>
      </div>
      <div className="inbox-messages simulator-thread">
        {cv?.messages.map((m) =>
          m.author === "sistema" ? (
            <p key={m.id} className="msg-system">
              {m.body}
            </p>
          ) : (
            // En el simulador tú eres el cliente: tus mensajes van a la derecha.
            <div key={m.id} className={`msg ${m.direction === "in" ? "msg-out msg-agente" : "msg-in msg-bot"}`}>
              <span className="msg-author">{m.direction === "in" ? "Cliente (tú)" : m.author === "bot" ? "Bot" : "Agente"}</span>
              <p>{m.body}</p>
            </div>
          ),
        )}
        {!cv && <p className="muted inbox-empty">Escribe como si fueras un cliente. El bot responde con el mismo guion que usará en WhatsApp.</p>}
        <div ref={end} />
      </div>
      <div className="inbox-tags">
        {examples.map((e) => (
          <button key={e} className="chip" disabled={!!busy} onClick={() => sendAs(e)}>
            {e.split("\n")[0].slice(0, 38)}
            {e.length > 38 ? "…" : ""}
          </button>
        ))}
      </div>
      <form
        className="inbox-composer"
        onSubmit={(e) => {
          e.preventDefault();
          void sendAs(text);
        }}
      >
        <textarea value={text} onChange={(e) => setText(e.target.value)} rows={2} placeholder="Mensaje del cliente…" aria-label="Mensaje del cliente" />
        <button className="btn btn-primary" disabled={!!busy || !text.trim()}>
          <Send size={16} />
          Enviar
        </button>
      </form>
      <div className="form-actions">
        {cv && (
          <button
            className="btn btn-secondary"
            onClick={() => {
              onOpen(cv.id);
              onClose();
            }}
          >
            Ver en la bandeja
          </button>
        )}
        <button
          className="btn btn-secondary"
          onClick={() => {
            setChatId(null);
            setFrom(`+34 600 ${Math.floor(100 + Math.random() * 899)} ${Math.floor(100 + Math.random() * 899)}`);
          }}
        >
          Empezar otra conversación
        </button>
        <button className="btn btn-primary" onClick={onClose}>
          Cerrar
        </button>
      </div>
    </Modal>
  );
}

function BotSettingsEditor({ bot, onClose }: { bot: BotSettings; onClose: () => void }) {
  const { busy, run } = useAction();
  const [b, setB] = useState(bot);
  const set = <K extends keyof BotSettings>(k: K, v: BotSettings[K]) => setB((x) => ({ ...x, [k]: v }));
  const save = () => run("bot", () => api("/bot-settings", "PATCH", b), "Ajustes del bot guardados.").then((ok) => ok && onClose());
  const DAYS = ["D", "L", "M", "X", "J", "V", "S"];

  return (
    <Modal eyebrow="BOT Y CANALES" title="Ajustes de mensajería" onClose={onClose}>
      <section className="panel compact-panel">
        <span className="eyebrow">CANALES</span>
        {b.channels.map((c) => (
          <div key={c.kind} className="signature-row">
            <div>
              <strong>{c.name}</strong>
              <small className="muted d-block">{c.display}</small>
            </div>
            <span className={`badge ${c.active ? "status-confirmed" : "status-pending"}`}>{c.active ? "Conectado" : "Sin conectar"}</span>
          </div>
        ))}
        <p className="muted small">Los canales se conectan en el servidor con las credenciales de Meta (ver docs/MENSAJERIA.md). Mientras tanto puedes afinar el guion con el simulador.</p>
      </section>
      <div className="form-grid">
        <label className="checkbox-row crm-field-span">
          <input type="checkbox" checked={b.enabled} onChange={(e) => set("enabled", e.target.checked)} />
          <strong>Bot encendido</strong>&nbsp;— apagado, los mensajes se guardan en la bandeja pero el bot no responde a nadie.
        </label>
        <label className="checkbox-row crm-field-span">
          <input type="checkbox" checked={b.autoCreateLeads} onChange={(e) => set("autoCreateLeads", e.target.checked)} />
          Crear el lead con el primer mensaje (si no, solo al etiquetar el chat o cuando el bot lo cualifica)
        </label>
        <label className="checkbox-row crm-field-span">
          <input type="checkbox" checked={b.aiEnabled} onChange={(e) => set("aiEnabled", e.target.checked)} />
          Usar IA para entender respuestas libres (necesita la clave de Anthropic en el servidor)
        </label>
        <label className="field crm-field-span">
          Etiquetas que guardan el chat como cliente (separadas por coma)
          <input value={b.saveLabels.join(", ")} onChange={(e) => set("saveLabels", e.target.value.split(",").map((s) => s.trim()).filter(Boolean))} />
        </label>
        <label className="field crm-field-span">
          Mensaje de bienvenida
          <textarea rows={3} value={b.welcomeText} onChange={(e) => set("welcomeText", e.target.value)} />
        </label>
        <label className="field crm-field-span">
          Mensaje al pasar a una persona
          <textarea rows={2} value={b.handoffText} onChange={(e) => set("handoffText", e.target.value)} />
        </label>
        <label className="field crm-field-span">
          Mensaje fuera de horario
          <textarea rows={2} value={b.outOfHoursText} onChange={(e) => set("outOfHoursText", e.target.value)} />
        </label>
        <fieldset className="crm-field-span">
          <legend>Días de atención y visitas</legend>
          {DAYS.map((d, i) => (
            <label key={i} className="checkbox-row">
              <input type="checkbox" checked={b.hours.days.includes(i)} onChange={(e) => set("hours", { ...b.hours, days: e.target.checked ? [...b.hours.days, i].sort() : b.hours.days.filter((x) => x !== i) })} />
              {d}
            </label>
          ))}
        </fieldset>
        <label className="field">
          Horario desde
          <input type="time" value={b.hours.from} onChange={(e) => set("hours", { ...b.hours, from: e.target.value })} />
        </label>
        <label className="field">
          Horario hasta
          <input type="time" value={b.hours.to} onChange={(e) => set("hours", { ...b.hours, to: e.target.value })} />
        </label>
        <label className="field">
          Duración de una visita (min)
          <input type="number" min={15} step={15} value={b.visitMinutes} onChange={(e) => set("visitMinutes", Number(e.target.value))} />
        </label>
        <label className="field">
          Renta máxima sobre ingresos (%)
          <input type="number" min={10} max={100} value={Math.round(b.maxRentShare * 100)} onChange={(e) => set("maxRentShare", Number(e.target.value) / 100)} />
        </label>
      </div>
      <div className="form-actions">
        <button className="btn btn-secondary" onClick={onClose}>
          Cancelar
        </button>
        <button className="btn btn-primary" disabled={!!busy} onClick={save}>
          Guardar
        </button>
      </div>
    </Modal>
  );
}
