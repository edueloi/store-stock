import type { BookingResult, PetFormData, PetStoreData, SlotItem } from "./types";

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export const apiBase = (slug: string) => `/api/public/pet-agenda/${encodeURIComponent(slug)}`;

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, init);
  } catch {
    throw new ApiError("Sem conexão com a internet. Verifique e tente novamente.", 0);
  }
  let data: any = null;
  try {
    data = await res.json();
  } catch {
    /* corpo vazio ou não-JSON */
  }
  if (!res.ok) {
    throw new ApiError(data?.error || data?.message || "Não foi possível concluir. Tente novamente.", res.status);
  }
  return data as T;
}

const qs = (params: Record<string, string | number | null | undefined>) => {
  const p = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v !== null && v !== undefined && v !== "") p.set(k, String(v));
  });
  return p.toString();
};

export const petApi = {
  store: (slug: string) => request<PetStoreData>(`${apiBase(slug)}`),
  availability: (slug: string, serviceId: number, month: string, professionalId?: number | null) =>
    request<{ days: { date: string; available: boolean }[] }>(
      `${apiBase(slug)}/availability?${qs({ service_id: serviceId, month, professional_id: professionalId })}`
    ),
  slots: (slug: string, serviceId: number, date: string, professionalId?: number | null) =>
    request<{ date: string; slots: SlotItem[] }>(
      `${apiBase(slug)}/slots?${qs({ service_id: serviceId, date, professional_id: professionalId })}`
    ),
  book: (
    slug: string,
    body: { service_id: number; date: string; time: string; professional_id?: number | null; size: string } & Omit<PetFormData, "size">
  ) =>
    request<BookingResult>(`${apiBase(slug)}/appointments`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  appointment: (slug: string, code: string) =>
    request<BookingResult>(`${apiBase(slug)}/appointments/${encodeURIComponent(code)}`),
  cancel: (slug: string, code: string, reason?: string) =>
    request<any>(`${apiBase(slug)}/appointments/${encodeURIComponent(code)}/cancel`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reason: reason || undefined }),
    }),
};
