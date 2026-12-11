export type PetSize = "small" | "medium" | "large";
export type PetSpecies = "dog" | "cat" | "other";

export interface PetTenantInfo {
  name: string;
  slug: string;
  logo_url?: string | null;
  primary_color?: string | null;
  whatsapp?: string | null;
  address?: string | null;
  city?: string | null;
  instagram_url?: string | null;
}

export interface PetPageSettings {
  page_title?: string | null;
  page_intro?: string | null;
  cover_url?: string | null;
  accent_color?: string | null;
  booking_enabled: boolean;
  auto_confirm: boolean;
  min_notice_hours?: number;
  max_advance_days?: number;
  cancel_limit_hours?: number;
  weekly_hours?: Record<string, { start: string; end: string }[]>;
}

export interface PetServiceItem {
  id: number;
  name: string;
  description?: string | null;
  price: number | string;
  price_by_size?: Partial<Record<PetSize, number | string>> | null;
  duration_min: number;
  species: "all" | PetSpecies;
  color?: string | null;
  image_url?: string | null;
}

export interface PetProfessionalItem {
  id: number;
  name: string;
  photo_url?: string | null;
  specialty?: string | null;
  service_ids?: number[] | null;
}

export interface PetStoreData {
  tenant: PetTenantInfo;
  settings: PetPageSettings;
  services: PetServiceItem[];
  professionals: PetProfessionalItem[];
}

export interface SlotItem {
  time: string;
  professional_ids: number[];
}

export interface PetFormData {
  tutor_name: string;
  tutor_phone: string;
  tutor_email: string;
  pet_name: string;
  species: PetSpecies | "";
  breed: string;
  size: PetSize | "";
  notes: string;
}

export interface BookingResult {
  code: string;
  status: string;
  start_at: string;
  end_at: string;
  price: number | string;
  service?: { name: string } | null;
  professional?: { name: string } | null;
  patient?: { pet_name?: string; tutor_name?: string } | null;
  pet_name?: string;
  tutor_name?: string;
}

export const EMPTY_FORM: PetFormData = {
  tutor_name: "",
  tutor_phone: "",
  tutor_email: "",
  pet_name: "",
  species: "",
  breed: "",
  size: "",
  notes: "",
};

export const SIZE_INFO: Record<PetSize, { label: string; hint: string }> = {
  small: { label: "Pequeno", hint: "até 10 kg" },
  medium: { label: "Médio", hint: "10 a 25 kg" },
  large: { label: "Grande", hint: "acima de 25 kg" },
};

export const SPECIES_LABEL: Record<PetSpecies, string> = { dog: "Cachorro", cat: "Gato", other: "Outro" };
