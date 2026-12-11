export type ApptStatus = "pending" | "confirmed" | "checked_in" | "in_progress" | "ready" | "done" | "cancelled" | "no_show";
export type Species = "dog" | "cat" | "other";
export type Size = "small" | "medium" | "large";

export interface PetService {
  id: number; name: string; description?: string | null; price: number; duration_min: number;
  species: "all" | Species; price_by_size?: { small?: number; medium?: number; large?: number } | null;
  color?: string | null; image_url?: string | null; is_active: boolean; sort_order: number;
}
export interface PetProfessional {
  id: number; name: string; photo_url?: string | null; specialty?: string | null; color?: string | null;
  service_ids?: number[] | null; is_active: boolean; sort_order: number;
}
export interface PetPatient {
  id: number; customer_id?: number | null; tutor_name: string; tutor_phone: string; tutor_email?: string | null;
  pet_name: string; species: Species; breed?: string | null; size: Size; birth_date?: string | null;
  notes?: string | null; photo_url?: string | null; appointments?: PetAppointment[];
  allergies?: string | null; weight_kg?: number | string | null; coat_type?: string | null; grooming_preferences?: string | null;
  vaccines_ok?: boolean | null; vet_notes?: string | null; last_visit_at?: string | null; next_suggested_at?: string | null;
}
export interface PetAppointment {
  id: number; code: string; patient_id: number; service_id: number; professional_id?: number | null;
  start_at: string; end_at: string; status: ApptStatus; source: "public" | "admin"; price: number | string;
  notes?: string | null; cancel_reason?: string | null;
  record?: ApptRecord | null; before_photo_url?: string | null; after_photo_url?: string | null;
  checked_in_at?: string | null; started_at?: string | null; ready_at?: string | null; picked_up_at?: string | null;
  notifications?: { type: string; at: string; via: string; ok: boolean }[] | null;
  patient?: PetPatient; service?: PetService; professional?: PetProfessional | null;
}
export interface ApptRecord {
  services_done?: string[]; bath_type?: string; grooming_style?: string; coat_condition?: string; skin_notes?: string;
  behavior?: string; products_used?: string; belongings?: string; observations?: string; next_visit_days?: number; weight_kg?: number;
}
export type MsgType = "confirmation" | "reminder" | "ready" | "cancelled" | "rescheduled" | "thanks";
export interface TimeRange { start: string; end: string }
export type WeeklyHours = Record<string, TimeRange[]>;
export interface ScheduleSettings {
  slot_step_min: number; min_notice_hours: number; max_advance_days: number; auto_confirm: boolean; capacity: number;
  cancel_limit_hours: number; weekly_hours: WeeklyHours; page_title?: string | null; page_intro?: string | null;
  cover_url?: string | null; accent_color?: string | null; booking_enabled: boolean; notify_whatsapp: boolean;
  messages?: Partial<Record<MsgType, string>> | null; reminder_hours_before?: number; msg_enabled?: Partial<Record<MsgType, boolean>> | null;
}
export interface TimeOff {
  id: number; professional_id?: number | null; start_at: string; end_at: string; reason?: string | null;
}
export interface Slot { time: string; professional_ids: number[] }
export interface Summary {
  today: { total: number; pending: number; confirmed: number; done: number };
  week_total: number; next: PetAppointment[]; revenue_month: number;
}
