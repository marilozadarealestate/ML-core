// Modelo de datos de ML CORE.
// Reconstruido a partir de lo que usa la interfaz original (GET /api/core/state).
// Cada colección corresponde a una tabla del esquema en supabase/migrations.

export type Role = "admin" | "manager" | "agent" | "assistant" | "atc";
export type AccessProfile = "full" | "property-loader";

export type Permission =
  | "publish"
  | "confidential"
  | "manageUsers"
  | "export"
  | "edit"
  | "validateOwnCatalogue"
  | "manageContacts"
  | "manageDemands"
  | "manageTasks";

export interface Goal {
  month: string; // YYYY-MM
  fees: number; // honorarios objetivo (€)
  deals: number; // operaciones cerradas objetivo
}

export interface User {
  id: string;
  name: string;
  email: string;
  username: string;
  phone?: string;
  role: Role;
  /** Zonas que atiende: se usan para asignar leads y propiedades automáticamente. */
  zones?: string[];
  /** % de los honorarios cobrados que corresponde al agente. */
  commissionPct?: number;
  goals?: Goal[];
  accessProfile?: AccessProfile;
  permissions: Permission[];
  active: boolean;
  createdAt: string;
}

export interface Session {
  user: User;
  csrf?: string;
}

export type Operation = "Alquiler" | "Venta" | "Alquiler temporal";
export type PropertyStatus = "Disponible" | "Reservada" | "Alquilada" | "Vendida" | "Retirada";
export type AvailabilityStatus = "Confirmada" | "Pendiente de confirmar" | "No disponible";
export type FieldStatus = "Confirmado" | "Pendiente" | "No aplica";

export interface Owner {
  id: string;
  /** Contacto del CRM (tipo Propietario) vinculado, si existe. */
  contactId?: string;
  name: string;
  phone?: string;
  email?: string;
  share?: number;
  notes?: string;
}

export interface Media {
  id: string;
  url: string;
  type: string;
  name: string;
  cover?: boolean;
  restricted?: boolean;
  /** Fotograma de vista previa (vídeos). */
  poster?: string;
}

export type DocumentKind =
  | "Escritura"
  | "Nota simple"
  | "Certificado energético"
  | "Cédula de habitabilidad"
  | "Recibo IBI"
  | "Contrato"
  | "Identificación"
  | "Justificante de ingresos"
  | "Otro";

export interface DocFile {
  id: string;
  kind: DocumentKind;
  name: string;
  url: string; // data URL en demo; ruta de Storage en producción
  size?: number;
  expiresAt?: string;
  uploadedAt: string;
  uploadedBy: string;
}

export type UnitStatus = "Disponible" | "Reservada" | "Alquilada" | "No disponible";

/** Unidad alquilable dentro de un inmueble: habitación (alquiler por habitaciones) o piso/planta. */
export interface Unit {
  id: string;
  kind: "Habitación" | "Piso";
  name: string;
  area: number | null;
  price: number | null;
  status: UnitStatus;
  privateBathroom?: boolean;
  furnished?: boolean;
  notes?: string;
}

export interface Note {
  id: string;
  text: string;
  author: string;
  createdAt: string;
}

export interface HistoryEntry {
  id: string;
  at: string;
  by: string;
  action: string;
  detail?: string;
}

export interface Property {
  id: string;
  reference: string;
  title: string;
  description: string;
  address: string;
  zone: string;
  municipality: string;
  typology?: string;
  operation: Operation | "";
  status: PropertyStatus | "";
  price: number | null;
  priceStatus?: string;
  bedrooms: number | null;
  bathrooms: number | null;
  area: number | null;
  availability: string;
  availabilityStatus: AvailabilityStatus;
  availabilityConfirmedAt?: string;
  availabilityPolicyDays?: number | null;
  approvedForMarketing: boolean;
  isOwnConfirmed?: boolean;
  details: Record<string, string | number | boolean | null>;
  fieldStatus: Record<string, FieldStatus>;
  features: string[];
  featureFacts?: Record<string, boolean>;
  /** Alquiler del inmueble completo o dividido por habitaciones / plantas. */
  rentalMode?: "Completo" | "Por habitaciones" | "Por plantas";
  units?: Unit[];
  documents?: DocFile[];
  /** Mostrar en la web pública (requiere approvedForMarketing). */
  publishOnWeb?: boolean;
  /** Dirección exacta visible en la web solo con permiso del propietario. */
  publishAddress?: boolean;
  owners: Owner[];
  collaboratorIds: string[];
  agentId?: string;
  notes: string;
  media: Media[];
  history: HistoryEntry[];
  source: "manual" | "demo" | "import";
  portfolio?: string;
  externalUrl?: string;
  mapPoint?: { lat: number; lng: number };
  archivedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export type ContactStatus = "Nuevo" | "Activo" | "En negociación" | "Cerrado" | "Archivado";

export type LeadRating = "Alta" | "Media" | "Baja";
export type LeadStatus = "Respondido" | "Sin respuesta" | "Formulario enviado" | "Parcial";

/** Cualificación del lead (columnas de la plantilla de WhatsApp). */
export interface LeadQualification {
  interest?: string; // Venta / Alquiler
  propertyOfInterest?: string;
  occupants?: string;
  documentation?: string;
  income?: string;
  pets?: string;
  guarantees?: string;
  rating?: LeadRating;
  leadStatus?: LeadStatus;
  contactDate?: string;
  budget?: number | null;
  zone?: string;
}

export interface Contact {
  id: string;
  name: string;
  phone: string;
  /** Teléfono normalizado (solo dígitos con prefijo): clave única para importar leads. */
  phoneKey?: string;
  email: string;
  language?: string;
  nationality?: string;
  source: string;
  status: ContactStatus;
  kind: "Comprador" | "Inquilino" | "Propietario" | "Inversor" | "Colaborador";
  assignedTo?: string;
  consent: boolean;
  tags: string[];
  notes: Note[];
  history: HistoryEntry[];
  lastFollowupAt?: string;
  nextAction?: { title: string; date: string } | null;
  qualification?: LeadQualification;
  documents?: DocFile[];
  importBatch?: string;
  createdAt: string;
}

export interface Demand {
  id: string;
  contactId: string;
  operation: Operation;
  budget: number | null;
  zones: string[];
  anyZone: boolean;
  requiredTypes: string[];
  anyType: boolean;
  minBedrooms: number;
  minArea: number;
  requiredFeatures: string[];
  preferredFeatures: string[];
  moveInDate?: string;
  notes?: string;
  active: boolean;
  createdAt: string;
}

export type TaskType = "Seguimiento" | "Visita" | "Llamada" | "Documentación" | "Captación" | "Firma";
export type TaskStatus = "Pendiente" | "En curso" | "Completada";

export interface Task {
  id: string;
  title: string;
  date: string; // YYYY-MM-DD (día completo) o ISO con hora
  type: TaskType;
  priority: "Alta" | "Normal" | "Baja";
  status: TaskStatus;
  done: boolean;
  propertyId?: string;
  contactId?: string;
  dealId?: string;
  assignedTo?: string;
  comments: Note[];
  /** Recordatorio al cliente (visitas): horas antes y canal. */
  reminder?: { hoursBefore: number; channel: "WhatsApp" | "Email" | "SMS"; sentAt?: string };
  createdAt: string;
}

export type DealStage = "Contacto inicial" | "Visita agendada" | "Visita realizada" | "Negociación" | "Cierre";
export type DealResult = "Abierta" | "Ganada" | "Perdida";

export interface Deal {
  id: string;
  title: string;
  propertyId: string;
  unitId?: string;
  contactId?: string;
  operation?: Operation;
  stage: DealStage;
  result: DealResult;
  lostReason?: string;
  cancelled?: boolean;
  agentId?: string;
  /** Importe de la operación (precio de venta o renta mensual). */
  amount?: number | null;
  /** Probabilidad de cierre 0-100. */
  probability: number;
  expectedCloseDate?: string;
  /** Comisión del agente ya liquidada. */
  agentPaidAt?: string;
  expectedFee: number | null;
  collectedFee: number | null;
  invoiceExpected?: number | null;
  invoiceCollected?: number | null;
  closeDate?: string;
  notes?: string;
  history: HistoryEntry[];
  createdAt: string;
}

export type ContractType =
  | "Arrendamiento de vivienda"
  | "Arrendamiento de temporada"
  | "Arrendamiento de habitación"
  | "Compraventa"
  | "Contrato de arras"
  | "Encargo de venta"
  | "Encargo de alquiler";

export type ContractStatus = "Borrador" | "Pendiente de firma" | "Firmado" | "Finalizado" | "Rescindido";

export interface Signature {
  party: string;
  name: string;
  signedAt?: string;
}

export interface Contract {
  id: string;
  reference: string;
  type: ContractType;
  status: ContractStatus;
  propertyId: string;
  unitId?: string;
  contactId?: string; // inquilino / comprador / propietario según tipo
  dealId?: string;
  ownerName: string;
  counterpartName: string;
  counterpartId?: string; // DNI/NIE/pasaporte
  startDate: string;
  endDate?: string;
  amount: number | null; // renta mensual o precio
  deposit?: number | null;
  paymentDay?: number;
  autoRenew?: boolean;
  noticeDays?: number;
  clauses?: string;
  signatures: Signature[];
  documents?: DocFile[];
  createdAt: string;
}

export interface Payment {
  id: string;
  contractId: string;
  period: string; // YYYY-MM
  amount: number;
  dueDate: string; // YYYY-MM-DD
  paidAt?: string;
  paidAmount?: number;
  method?: string;
}

export interface Invoice {
  id: string;
  number: string;
  date: string;
  customerName: string;
  customerTaxId?: string;
  contactId?: string;
  dealId?: string;
  contractId?: string;
  concept: string;
  base: number;
  vatPct: number;
  status: "Emitida" | "Cobrada" | "Anulada";
  paidAt?: string;
}

export interface AutomationSettings {
  coldLeadDays: number;
  contractNoticeDays: number;
  visitReminderHours: number;
  rentGraceDays: number;
  autoAssignLeads: boolean;
  documentExpiryDays: number;
  dismissed: string[];
  /** Plantillas de mensajes; si falta, se usan las de partida. */
  messageTemplates?: MessageTemplate[];
}

export interface MessageTemplate {
  id: string;
  name: string;
  category: "Cliente" | "Propietario" | "General";
  text: string;
}

export interface CoreState {
  properties: Property[];
  contacts: Contact[];
  demands: Demand[];
  tasks: Task[];
  deals: Deal[];
  users: User[];
  contracts: Contract[];
  payments: Payment[];
  invoices: Invoice[];
  settings: AutomationSettings;
  conversations: Conversation[];
  bot: BotSettings;
  matchTracks: MatchTrack[];
  prospects: Prospect[];
  database:{ connected: boolean; mode: "demo" | "api"; revision: number };
}

export type MatchDecision = "Compatible" | "Parcialmente compatible" | "Pendiente de verificar" | "Descartado";

/** Captación: propietario que aún no ha firmado el encargo. */
export type ProspectStage = "Nuevo" | "Contactado" | "Visita de valoración" | "Propuesta enviada" | "Encargo firmado" | "Descartado";

export interface Prospect {
  id: string;
  ownerName: string;
  phone: string;
  email?: string;
  address: string;
  zone: string;
  municipality: string;
  typology?: string;
  operation?: Operation | "";
  /** Precio que pide o espera el propietario. */
  expectedPrice?: number | null;
  /** Precio que proponemos tras la valoración. */
  valuation?: number | null;
  source: string;
  stage: ProspectStage;
  capturedBy?: string;
  assignedTo?: string;
  nextAction?: { title: string; date: string } | null;
  notes: string;
  lostReason?: string;
  propertyId?: string;
  contactId?: string;
  history: HistoryEntry[];
  createdAt: string;
  updatedAt: string;
}

/** Embudo de cruces (como Inmovilla): qué se ha hecho con cada pareja propiedad ↔ demanda. */
export type MatchStage = "Pendiente de valorar" | "No enviado" | "Enviado" | "Descartado" | "Interesante" | "Visita" | "Oferta";

export interface MatchTrack {
  id: string;
  propertyId: string;
  demandId: string;
  contactId: string;
  stage: MatchStage;
  note?: string;
  dealId?: string;
  taskId?: string;
  history: { at: string; by: string; stage: MatchStage; note?: string }[];
  updatedAt: string;
  createdAt: string;
}

export interface MatchResult {
  propertyId: string;
  demandId: string;
  contactId: string;
  decision: MatchDecision;
  reasons: string[];
  missing: string[];
  failures: string[];
  preferences: string[];
  score: number;
}

// ---------- Mensajería unificada (WhatsApp, Instagram, formularios web) ----------
export type ChannelKind = "whatsapp" | "instagram" | "web";

export interface ChatMessage {
  id: string;
  direction: "in" | "out";
  author: "contacto" | "bot" | "agente" | "sistema";
  body: string;
  at: string;
  userName?: string;
  status?: string;
}

export interface Conversation {
  id: string;
  channel: ChannelKind;
  externalUserId: string;
  displayName: string;
  contactId?: string;
  propertyId?: string;
  status: "Abierta" | "Pendiente" | "Cerrada";
  /** bot = responde el bot; humano = lo lleva una persona y el bot calla. */
  mode: "bot" | "humano";
  assignedTo?: string;
  labels: string[];
  botState?: unknown;
  unread: number;
  lastMessageAt: string;
  messages: ChatMessage[];
}

export interface BotSettings {
  /** Interruptor general: apagado, los mensajes se guardan pero el bot no responde. */
  enabled: boolean;
  autoCreateLeads: boolean;
  /** Etiquetas que, al ponerlas en un chat, guardan el contacto como cliente en el CRM. */
  saveLabels: string[];
  welcomeText: string;
  handoffText: string;
  outOfHoursText: string;
  hours: { days: number[]; from: string; to: string };
  visitMinutes: number;
  maxRentShare: number;
  aiEnabled: boolean;
  channels: { kind: ChannelKind; name: string; display: string; active: boolean }[];
}

/** Enlace privado de un inmueble OFF MARKET para un cliente (tabla share_links). */
export interface ShareLink {
  id: string;
  url: string;
  propertyId: string;
  contactId?: string | null;
  demandId?: string | null;
  note?: string | null;
  createdBy?: string | null;
  createdAt: string;
  expiresAt: string;
  revokedAt?: string | null;
  views: number;
  firstViewedAt?: string | null;
  lastViewedAt?: string | null;
}
