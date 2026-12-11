import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { PawPrint } from "lucide-react";
import { petApi } from "../../components/pet-booking/api";
import BookingHeader from "../../components/pet-booking/BookingHeader";
import DateTimeStep from "../../components/pet-booking/DateTimeStep";
import DetailsStep, { validateForm, type FormErrors } from "../../components/pet-booking/DetailsStep";
import InstallBanner from "../../components/pet-booking/InstallBanner";
import ManageAppointment from "../../components/pet-booking/ManageAppointment";
import ProfessionalStep from "../../components/pet-booking/ProfessionalStep";
import ReviewStep from "../../components/pet-booking/ReviewStep";
import ServiceStep from "../../components/pet-booking/ServiceStep";
import { BookingSkeleton, StateScreen } from "../../components/pet-booking/StateScreen";
import Stepper from "../../components/pet-booking/Stepper";
import SuccessScreen from "../../components/pet-booking/SuccessScreen";
import { usePetPageMeta } from "../../components/pet-booking/usePetPageMeta";
import { EMPTY_FORM } from "../../components/pet-booking/types";
import type { BookingResult, PetFormData, PetServiceItem, PetStoreData } from "../../components/pet-booking/types";
import { buildAccentTheme, loadSavedForm, phoneDigits, priceFor, saveForm, whatsappLink } from "../../components/pet-booking/utils";
import { buildStorePath, resolveStoreSlug } from "../Store/store-routing";

type StepKey = "service" | "professional" | "datetime" | "details" | "review";
const STEP_LABEL: Record<StepKey, string> = {
  service: "Serviço",
  professional: "Profissional",
  datetime: "Data e horário",
  details: "Seus dados e do pet",
  review: "Revisão e confirmação",
};

function initialForm(): PetFormData {
  const saved = loadSavedForm();
  return {
    ...EMPTY_FORM,
    tutor_name: saved.tutor_name || "",
    tutor_phone: saved.tutor_phone || "",
    tutor_email: saved.tutor_email || "",
    pet_name: saved.pet_name || "",
    species: (saved.species as PetFormData["species"]) || "",
    breed: saved.breed || "",
    size: (saved.size as PetFormData["size"]) || "",
  };
}

export default function PetBooking() {
  const { slug: routeSlug } = useParams<{ slug?: string }>();
  const slug = resolveStoreSlug(routeSlug);
  const location = useLocation();
  const navigate = useNavigate();
  const reduced = useReducedMotion();

  const [store, setStore] = useState<PetStoreData | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<{ status: number; msg: string } | null>(null);

  const [step, setStep] = useState<StepKey>("service");
  const [service, setService] = useState<PetServiceItem | null>(null);
  const [professionalId, setProfessionalId] = useState<number | null>(null);
  const [date, setDate] = useState("");
  const [time, setTime] = useState("");
  const [form, setForm] = useState<PetFormData>(initialForm);
  const [errors, setErrors] = useState<FormErrors>({});
  const [notice, setNotice] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const [result, setResult] = useState<{ booking: BookingResult; serviceName: string; petName: string } | null>(null);
  const stepRef = useRef<HTMLDivElement>(null);

  const consultCode = useMemo(() => location.pathname.match(/\/agendar\/consulta\/([^/?#]+)/)?.[1] || "", [location.pathname]);
  const basePath = buildStorePath(routeSlug, "/agendar");

  const theme = useMemo(
    () => buildAccentTheme(store?.settings.accent_color || store?.tenant.primary_color),
    [store?.settings.accent_color, store?.tenant.primary_color]
  );
  usePetPageMeta(store ? slug : "", store?.tenant.name, theme.accent);

  const load = useCallback(() => {
    if (!slug) {
      setLoading(false);
      setLoadError({ status: 404, msg: "" });
      return;
    }
    setLoading(true);
    setLoadError(null);
    petApi
      .store(slug)
      .then(setStore)
      .catch((e) => setLoadError({ status: e.status ?? 0, msg: e.message }))
      .finally(() => setLoading(false));
  }, [slug]);
  useEffect(load, [load]);

  const hasPros = (store?.professionals.length || 0) > 0;
  const stepKeys: StepKey[] = hasPros ? ["service", "professional", "datetime", "details", "review"] : ["service", "datetime", "details", "review"];

  const eligiblePros = useCallback(
    (s: PetServiceItem | null) =>
      !s || !store ? [] : store.professionals.filter((p) => !Array.isArray(p.service_ids) || p.service_ids.includes(s.id)),
    [store]
  );
  const pros = eligiblePros(service);

  // Foco e rolagem ao trocar de etapa
  useEffect(() => {
    window.scrollTo({ top: 0 });
    stepRef.current?.focus({ preventScroll: true });
  }, [step, result, consultCode]);

  const whatsapp = whatsappLink(store?.tenant.whatsapp);
  const rootStyle = {
    "--pb-accent": theme.accent,
    "--pb-on": theme.onAccent,
    "--pb-ink": theme.ink,
    "--pb-soft": theme.soft,
    "--pb-softer": theme.softer,
    "--pb-ring": theme.ring,
  } as React.CSSProperties;

  const shell = (children: React.ReactNode) => (
    <div style={rootStyle} className="min-h-screen w-full overflow-x-clip bg-gradient-to-b from-[var(--pb-soft)] to-slate-50 font-sans sm:px-4 sm:py-8">
      <main className="mx-auto w-full max-w-xl overflow-x-clip bg-white sm:rounded-[28px] sm:shadow-2xl sm:shadow-slate-900/10">
        {children}
        <footer className="flex items-center justify-center gap-1.5 pb-6 pt-2 text-[11px] text-slate-400">
          <PawPrint className="h-3 w-3" aria-hidden="true" /> Agendamento online
        </footer>
      </main>
    </div>
  );

  if (loading) return shell(<BookingSkeleton />);

  if (loadError || !store) {
    const notFound = loadError?.status === 404;
    return shell(
      <StateScreen
        kind={notFound ? "notfound" : "error"}
        title={notFound ? "Loja não encontrada" : "Não foi possível carregar"}
        text={notFound ? "Confira o link recebido. Esta loja não possui agendamento online disponível." : loadError?.msg || "Tente novamente em instantes."}
        onRetry={notFound ? undefined : load}
      />
    );
  }

  const { tenant, settings, services } = store;

  if (!settings.booking_enabled) {
    return shell(
      <>
        <BookingHeader tenant={tenant} settings={{ ...settings, page_intro: null }} />
        <StateScreen
          kind="disabled"
          title="Agenda indisponível no momento"
          text="Esta loja não está recebendo agendamentos online agora. Fale diretamente com a gente para marcar seu horário."
          whatsappHref={whatsapp}
        />
      </>
    );
  }

  const header = <BookingHeader tenant={tenant} settings={settings} />;

  const resetFlow = () => {
    setStep("service");
    setService(null);
    setProfessionalId(null);
    setDate("");
    setTime("");
    setNotice("");
    setSubmitError("");
    setErrors({});
    setResult(null);
    setForm((f) => ({ ...f, notes: "" }));
    if (consultCode) navigate(basePath);
  };

  // Tela de consulta/cancelamento
  if (consultCode) {
    return shell(
      <>
        {header}
        <ManageAppointment slug={slug} code={consultCode} tenant={tenant} cancelLimitHours={settings.cancel_limit_hours} onNew={resetFlow} />
      </>
    );
  }

  if (result) {
    return shell(
      <>
        {header}
        <div ref={stepRef} tabIndex={-1} className="outline-none">
          <SuccessScreen
            booking={result.booking}
            tenant={tenant}
            petName={result.petName}
            serviceName={result.serviceName}
            onManage={() => navigate(`${basePath}/consulta/${result.booking.code}`)}
            onNew={resetFlow}
          />
        </div>
      </>
    );
  }

  // ─── Navegação entre etapas ────────────────────────────────────────────────
  const idx = stepKeys.indexOf(step);
  const goBack = () => {
    if (step === "datetime") setStep(pros.length > 0 ? "professional" : "service");
    else if (step === "details") setStep("datetime");
    else if (step === "review") setStep("details");
    else if (step === "professional") setStep("service");
  };

  const pickService = (s: PetServiceItem) => {
    if (service?.id !== s.id) {
      setDate("");
      setTime("");
      setProfessionalId(null);
    }
    setService(s);
    setForm((f) => (!f.species && (s.species === "dog" || s.species === "cat") ? { ...f, species: s.species } : f));
    setStep(eligiblePros(s).length > 0 ? "professional" : "datetime");
  };

  const pickProfessional = (id: number | null) => {
    if (id !== professionalId) {
      setDate("");
      setTime("");
    }
    setProfessionalId(id);
    setStep("datetime");
  };

  const patchForm = (patch: Partial<PetFormData>) => {
    setForm((f) => ({ ...f, ...patch }));
    setErrors((e) => {
      const next = { ...e };
      (Object.keys(patch) as (keyof PetFormData)[]).forEach((k) => delete next[k]);
      return next;
    });
  };

  const continueDetails = () => {
    const e = validateForm(form);
    setErrors(e);
    if (Object.keys(e).length === 0) {
      setSubmitError("");
      setStep("review");
    } else {
      setTimeout(() => document.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus(), 50);
    }
  };

  const professionalName = !hasPros || pros.length === 0 ? undefined : store.professionals.find((p) => p.id === professionalId)?.name || null;
  const price = service ? priceFor(service, form.size) : 0;

  const confirm = async () => {
    if (!service || !date || !time || !form.size || !form.species) return;
    setSubmitting(true);
    setSubmitError("");
    try {
      const booking = await petApi.book(slug, {
        service_id: service.id,
        date,
        time,
        professional_id: professionalId ?? undefined,
        tutor_name: form.tutor_name.trim(),
        tutor_phone: phoneDigits(form.tutor_phone),
        tutor_email: form.tutor_email.trim() || undefined,
        pet_name: form.pet_name.trim(),
        species: form.species,
        breed: form.breed.trim() || undefined,
        size: form.size,
        notes: form.notes.trim() || undefined,
      } as any);
      saveForm({
        tutor_name: form.tutor_name.trim(),
        tutor_phone: form.tutor_phone,
        tutor_email: form.tutor_email.trim(),
        pet_name: form.pet_name.trim(),
        species: form.species,
        breed: form.breed.trim(),
        size: form.size,
      });
      setResult({ booking, serviceName: booking.service?.name || service.name, petName: form.pet_name.trim() });
    } catch (e: any) {
      if (e.status === 409) {
        setTime("");
        setNotice(e.message || "Esse horário acabou de ser preenchido. Escolha outro horário.");
        setRefreshKey((k) => k + 1);
        setStep("datetime");
      } else {
        setSubmitError(e.message);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const showNextBar = step === "datetime" || step === "details";
  const nextDisabled = step === "datetime" && (!date || !time);

  return shell(
    <>
      {header}
      <InstallBanner storeName={tenant.name} />
      <Stepper labels={stepKeys.map((k) => STEP_LABEL[k])} current={idx} onBack={idx > 0 ? goBack : undefined} />
      <div ref={stepRef} tabIndex={-1} className="px-5 pb-6 pt-4 outline-none">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={step}
            initial={reduced ? false : { opacity: 0, x: 24 }}
            animate={{ opacity: 1, x: 0 }}
            exit={reduced ? undefined : { opacity: 0, x: -24 }}
            transition={{ duration: 0.2 }}
          >
            {step === "service" && <ServiceStep services={services} selectedId={service?.id ?? null} onSelect={pickService} />}
            {step === "professional" && service && <ProfessionalStep professionals={pros} selectedId={professionalId} onSelect={pickProfessional} />}
            {step === "datetime" && service && (
              <DateTimeStep
                slug={slug}
                service={service}
                professionalId={professionalId}
                maxAdvanceDays={settings.max_advance_days || 60}
                date={date}
                time={time}
                refreshKey={refreshKey}
                notice={notice}
                onChange={(d, t) => {
                  setDate(d);
                  setTime(t);
                  if (t) setNotice("");
                }}
              />
            )}
            {step === "details" && service && <DetailsStep form={form} onChange={patchForm} service={service} errors={errors} />}
            {step === "review" && service && (
              <ReviewStep
                service={service}
                professionalName={professionalName}
                date={date}
                time={time}
                form={form}
                price={price}
                autoConfirm={settings.auto_confirm}
                cancelLimitHours={settings.cancel_limit_hours}
                submitting={submitting}
                error={submitError}
                onConfirm={confirm}
                onEdit={(k) => setStep(k === "professional" && pros.length === 0 ? "service" : k)}
              />
            )}
          </motion.div>
        </AnimatePresence>
      </div>
      {showNextBar && (
        <div className="sticky bottom-0 z-10 border-t border-slate-100 bg-white/95 p-4 pb-[max(1rem,env(safe-area-inset-bottom))] backdrop-blur">
          <button
            type="button"
            disabled={nextDisabled}
            onClick={() => (step === "datetime" ? setStep("details") : continueDetails())}
            className="min-h-14 w-full rounded-2xl bg-[var(--pb-accent)] px-5 text-base font-extrabold text-[var(--pb-on)] shadow-lg transition active:scale-[0.98] disabled:opacity-40 focus:outline-none focus-visible:ring-4 focus-visible:ring-[var(--pb-ring)]"
          >
            {step === "datetime" && nextDisabled ? "Escolha dia e horário" : "Continuar"}
          </button>
        </div>
      )}
    </>
  );
}
