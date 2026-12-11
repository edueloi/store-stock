import type { ReactNode } from "react";
import { Badge } from "../ui";
import { spDate, spTime } from "./api";
import { PetAvatar as SharedPetAvatar } from "./shared";
import type { PetAppointment, PetPatient } from "./types";

/* Peças privadas da tela "Pets e tutores": avatar, resumo de visitas calculado a partir dos agendamentos e rótulos. */

export const COAT_LABEL: Record<string, string> = { curto: "Curto", medio: "Médio", "médio": "Médio", longo: "Longo", duplo: "Duplo", cacheado: "Cacheado" };
export const COAT_OPTIONS = ["curto", "medio", "longo", "duplo", "cacheado"];
export const SIZE_HINT = { small: "até 10 kg", medium: "10 a 25 kg", large: "acima de 25 kg" } as const;
export const BEHAVIOR_LABEL: Record<string, string> = { calm: "Calmo", agitated: "Agitado", aggressive: "Bravo", fearful: "Medroso" };

export type PetVisit = {
  last?: { date: string; service?: string };
  /** Próximo atendimento já agendado. */
  next?: { date: string; time: string; service?: string };
  /** Retorno sugerido (último atendimento concluído + dias do registro). */
  suggested?: string;
  doneCount: number;
};

const DAY = 86_400_000;
const ACTIVE = ["pending", "confirmed", "checked_in", "in_progress"];

/** Uma única busca de agendamentos vira o resumo de visitas de todos os pets da lista. */
export function buildVisits(appts: PetAppointment[]): Map<number, PetVisit> {
  const now = Date.now();
  const map = new Map<number, PetVisit>();
  const lastMs = new Map<number, number>();
  const nextMs = new Map<number, number>();
  const lastDone = new Map<number, PetAppointment>();
  const get = (id: number) => { let v = map.get(id); if (!v) { v = { doneCount: 0 }; map.set(id, v); } return v; };
  for (const a of appts) {
    const start = new Date(a.start_at).getTime();
    const v = get(a.patient_id);
    if ((a.status === "done" || a.status === "ready") && start <= now) {
      v.doneCount += 1;
      if (start > (lastMs.get(a.patient_id) ?? 0)) { lastMs.set(a.patient_id, start); v.last = { date: spDate(a.start_at), service: a.service?.name }; }
      const prev = lastDone.get(a.patient_id);
      if (a.status === "done" && (!prev || start > new Date(prev.start_at).getTime())) lastDone.set(a.patient_id, a);
    } else if (ACTIVE.includes(a.status) && new Date(a.end_at).getTime() >= now) {
      if (start < (nextMs.get(a.patient_id) ?? Infinity)) { nextMs.set(a.patient_id, start); v.next = { date: spDate(a.start_at), time: spTime(a.start_at), service: a.service?.name }; }
    }
  }
  for (const [id, a] of lastDone) {
    const days = a.record?.next_visit_days;
    if (days) get(id).suggested = spDate(new Date(new Date(a.start_at).getTime() + days * DAY));
  }
  return map;
}

export const hasCare = (p: PetPatient) => !!(p.allergies?.trim() || p.notes?.trim() || p.vaccines_ok === false);

/** Avatar do pet (o mesmo da agenda: foto ou emoji da espécie). */
export function PetAvatar({ pet, size = "md", className }: { pet: Pick<PetPatient, "species" | "photo_url" | "pet_name">; size?: "sm" | "md" | "lg"; className?: string }) {
  return <SharedPetAvatar patient={pet} size={size} className={className} />;
}

/** Selos de atenção (alergia, cuidados, vacinas). */
export function PetFlags({ pet, max }: { pet: PetPatient; max?: number }) {
  const flags: { key: string; node: ReactNode }[] = [];
  if (pet.allergies?.trim()) flags.push({ key: "al", node: <span title={pet.allergies}><Badge color="danger">Alergia</Badge></span> });
  if (pet.notes?.trim()) flags.push({ key: "no", node: <span title={pet.notes}><Badge color="warning">Cuidados</Badge></span> });
  if (pet.vaccines_ok === false) flags.push({ key: "va", node: <Badge color="orange">Vacinas pendentes</Badge> });
  const shown = max ? flags.slice(0, max) : flags;
  return <>{shown.map((f) => <span key={f.key} className="inline-flex">{f.node}</span>)}</>;
}

/** Idade legível a partir da data de nascimento (YYYY-MM-DD). */
export function petAge(birth?: string | null, today = spDate(new Date())) {
  if (!birth) return "";
  const b = birth.slice(0, 10).split("-").map(Number);
  const t = today.split("-").map(Number);
  let months = (t[0] - b[0]) * 12 + (t[1] - b[1]);
  if (t[2] < b[2]) months -= 1;
  if (months < 0) return "";
  if (months < 1) return "menos de 1 mês";
  if (months < 12) return `${months} ${months === 1 ? "mês" : "meses"}`;
  const y = Math.floor(months / 12);
  const m = months % 12;
  return `${y} ${y === 1 ? "ano" : "anos"}${m ? ` e ${m} ${m === 1 ? "mês" : "meses"}` : ""}`;
}
