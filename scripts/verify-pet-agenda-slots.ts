// Verificação do motor de horários da Agenda Pet (sem banco). Rodar: npx tsx scripts/verify-pet-agenda-slots.ts
import assert from "assert";

import { computeSlots, localToDate, parseWeeklyHours, pickLeastBusy, priceForSize, DEFAULT_WEEKLY_HOURS, PetAgendaError, OCCUPYING_STATUSES, ALL_STATUSES } from "../backend/services/pet-agenda/slots";

let n = 0;
function t(name: string, fn: () => void) { fn(); n++; console.log("ok -", name); }

// 2026-12-14 = segunda-feira. "Agora" bem antes, para não interferir.
const NOW = localToDate("2026-12-10", "08:00");
const MON = "2026-12-14";
const base = {
  date: MON, durationMin: 60, now: NOW, professionals: [] as Array<{ id: number }>, appointments: [], timeOff: [],
  settings: { slot_step_min: 30, min_notice_hours: 2, max_advance_days: 60, capacity: 1, weekly_hours: DEFAULT_WEEKLY_HOURS },
};
const times = (r: Array<{ time: string }>) => r.map((s) => s.time);
const iv = (pro: number | null, a: string, b: string, date = MON) => ({ professional_id: pro, start: localToDate(date, a), end: localToDate(date, b) });

t("blocos e passo: 09-12 e 13-18, serviço 60min, passo 30", () => {
  const r = times(computeSlots(base));
  assert.deepStrictEqual(r.slice(0, 5), ["09:00", "09:30", "10:00", "10:30", "11:00"]);
  assert.ok(!r.includes("11:30"), "11:30 + 60min passaria do fim do bloco");
  assert.ok(!r.includes("12:00") && !r.includes("12:30"), "intervalo de almoço");
  assert.ok(r.includes("13:00") && r.includes("17:00") && !r.includes("17:30"));
});
t("passo 60 e duração 90", () => {
  const r = times(computeSlots({ ...base, durationMin: 90, settings: { ...base.settings, slot_step_min: 60 } }));
  assert.deepStrictEqual(r, ["09:00", "10:00", "13:00", "14:00", "15:00", "16:00"]);
});
t("duração maior que o bloco: nenhum horário", () => {
  assert.deepStrictEqual(computeSlots({ ...base, durationMin: 400 }), []);
});
t("domingo fechado", () => {
  assert.deepStrictEqual(computeSlots({ ...base, date: "2026-12-13" }), []);
});
t("sobreposição [start,end): agendamento 10-11 remove 09:30, 10:00, 10:30 (60min) mas não 09:00 nem 11:00", () => {
  const r = times(computeSlots({ ...base, appointments: [iv(null, "10:00", "11:00")] }));
  assert.ok(r.includes("09:00") && r.includes("11:00"));
  assert.ok(!r.includes("09:30") && !r.includes("10:00") && !r.includes("10:30"));
});
t("capacidade 2 aceita 2 simultâneos, não 3", () => {
  const s = { ...base.settings, capacity: 2 };
  const one = times(computeSlots({ ...base, settings: s, appointments: [iv(null, "10:00", "11:00")] }));
  assert.ok(one.includes("10:00"));
  const two = times(computeSlots({ ...base, settings: s, appointments: [iv(null, "10:00", "11:00"), iv(null, "10:00", "11:00")] }));
  assert.ok(!two.includes("10:00"));
});
t("antecedência mínima", () => {
  const now = localToDate(MON, "09:10");
  const r = times(computeSlots({ ...base, durationMin: 30, now }));
  assert.strictEqual(r[0], "11:30", "09:10 + 2h = 11:10 -> primeiro passo 11:30? (11:00 < 11:10)");
});
t("limite de dias à frente", () => {
  assert.deepStrictEqual(computeSlots({ ...base, settings: { ...base.settings, max_advance_days: 1 } }), []);
  assert.ok(computeSlots({ ...base, settings: { ...base.settings, max_advance_days: 4 } }).length > 0);
});
t("data passada", () => {
  assert.deepStrictEqual(computeSlots({ ...base, date: "2026-12-01" }), []);
});
t("folga da loja toda bloqueia", () => {
  const r = times(computeSlots({ ...base, timeOff: [iv(null, "13:00", "15:00")] }));
  assert.ok(!r.includes("13:00") && !r.includes("14:00") && r.includes("15:00") && r.includes("09:00"));
});
t("com profissionais: folga de um deixa o outro livre", () => {
  const pros = [{ id: 1 }, { id: 2 }];
  const r = computeSlots({ ...base, professionals: pros, timeOff: [iv(1, "09:00", "12:00")] });
  assert.deepStrictEqual(r.find((s) => s.time === "09:00")?.professional_ids, [2]);
  assert.deepStrictEqual(r.find((s) => s.time === "13:00")?.professional_ids, [1, 2]);
});
t("com profissionais: ocupado some do horário, e ambos ocupados remove o slot", () => {
  const pros = [{ id: 1 }, { id: 2 }];
  const a = computeSlots({ ...base, professionals: pros, appointments: [iv(1, "10:00", "11:00")] });
  assert.deepStrictEqual(a.find((s) => s.time === "10:00")?.professional_ids, [2]);
  const b = computeSlots({ ...base, professionals: pros, appointments: [iv(1, "10:00", "11:00"), iv(2, "10:30", "11:30")] });
  assert.ok(!times(b).includes("10:30") && times(b).includes("09:00") && times(b).includes("11:00"));
});
t("professional_id informado considera só ele", () => {
  const pros = [{ id: 1 }, { id: 2 }];
  const r = computeSlots({ ...base, professionals: pros, professionalId: 2, appointments: [iv(2, "09:00", "10:00")] });
  assert.ok(!times(r).includes("09:00"));
  const r1 = computeSlots({ ...base, professionals: pros, professionalId: 1, appointments: [iv(2, "09:00", "10:00")] });
  assert.deepStrictEqual(r1.find((s) => s.time === "09:00")?.professional_ids, [1]);
});
t("pickLeastBusy escolhe o menos ocupado do dia", () => {
  const day = [iv(1, "09:00", "10:00"), iv(1, "10:00", "11:00"), iv(2, "09:00", "10:00")];
  assert.strictEqual(pickLeastBusy([1, 2], day), 2);
  assert.strictEqual(pickLeastBusy([1, 2], []), 1);
  assert.strictEqual(pickLeastBusy([], day), null);
});
t("preço por porte", () => {
  assert.strictEqual(priceForSize({ price: 40, price_by_size: { small: 50, large: 90 } }, "large"), 90);
  assert.strictEqual(priceForSize({ price: 40, price_by_size: { small: 50 } }, "medium"), 40);
  assert.strictEqual(priceForSize({ price: "40.00", price_by_size: null }, "small"), 40);
});
t("parseWeeklyHours valida", () => {
  assert.ok(parseWeeklyHours({ "1": [{ start: "09:00", end: "10:00" }] })["0"].length === 0);
  assert.throws(() => parseWeeklyHours({ "1": [{ start: "10:00", end: "09:00" }] }), PetAgendaError);
  assert.throws(() => parseWeeklyHours({ "1": [{ start: "09:00", end: "11:00" }, { start: "10:00", end: "12:00" }] }), PetAgendaError);
  assert.throws(() => parseWeeklyHours({ "1": [{ start: "9h", end: "10:00" }] }), PetAgendaError);
});
t("fuso: 09:00 local = 12:00Z", () => {
  assert.strictEqual(localToDate(MON, "09:00").toISOString(), "2026-12-14T12:00:00.000Z");
});

t("status que ocupam horario (v2)", () => {
  assert.deepStrictEqual([...OCCUPYING_STATUSES], ["pending", "confirmed", "checked_in", "in_progress", "ready", "done"]);
  for (const st of ["cancelled", "no_show"]) assert.ok(!(OCCUPYING_STATUSES as readonly string[]).includes(st) && (ALL_STATUSES as readonly string[]).includes(st));
  assert.strictEqual(ALL_STATUSES.length, 8);
});

console.log(`\n${n} verificacoes passaram.`);
process.exit(0);
