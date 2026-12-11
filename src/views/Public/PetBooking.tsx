import { useCallback, useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { PawPrint } from "lucide-react";
import { ToastProvider } from "../../components/ui";
import "../../components/pet-booking/booking.css";
import ActionBar from "../../components/pet-booking/ActionBar";
import { petApi } from "../../components/pet-booking/api";
import BookingHeader from "../../components/pet-booking/BookingHeader";
import BookingSummary from "../../components/pet-booking/BookingSummary";
import type { SummaryData } from "../../components/pet-booking/BookingSummary";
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
import { StepHeading } from "../../components/pet-booking/ui";
import { usePetPageMeta } from "../../components/pet-booking/usePetPageMeta";
import { EMPTY_FORM } from "../../components/pet-booking/types";
import type { BookingResult, PetFormData, PetServiceItem, PetStoreData } from "../../components/pet-booking/types";
import { buildAccentTheme, clearSavedForm, hasSizePricing, loadSavedForm, minPrice, phoneDigits, priceFor, saveForm, themeVars, whatsappLink } from "../../components/pet-booking/utils";
import { buildStorePath, resolveStoreSlug } from "../Store/store-routing";

type StepKey = "service" | "professional" | "datetime" | "details" | "review";
const STEP_LABEL: Record<StepKey, string> = {
  service: "Serviço",
  professional: "Profissional",
  datetime: "Data e horário",
  details: "Seus dados e do pet",
  review: "Revisão e confirmação",
};
const STEP_SHORT: Record<StepKey, string> = {
  service: "Serviço",
  professional: "Profissional",
  datetime: "Data e hora",
  details: "Seus dados",
  review: "Revisão",
};
const STEP_HEADING: Record<StepKey, { title: string; help: string }> = {
  service: { title: "Qual serviço você quer?", help: "Escolha o cuidado ideal para o seu pet. O valor final depende do porte, quando houver." },
  professional: { title: "Com quem prefere agendar?", help: "Escolha um profissional ou deixe com a gente: assim aparecem mais horários." },
  datetime: { title: "Quando fica melhor?", help: "Os dias destacados no calendário têm horários livres." },
  details: { title: "Quem vamos receber?", help: "Só o essencial. Leva menos de um minuto." },
  review: { title: "Confira e confirme", help: "Revise os dados. Dá para alterar qualquer item antes de confirmar." },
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
  const [attempted, setAttempted] = useState(false);
  const [remember, setRemember] = useState(true);
  const [notice, setNotice] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const [result, setResult] = useState<{ booking: BookingResult; serviceName: string; petName: string } | null>(null);

  const consultCode = useMemo(() => location.pathname.match(/\/agendar\/consulta\/([^/?#]+)/)?.[1] || "", [location.pathname]);
  const basePath = buildStorePath(routeSlug, "/agendar");

  const theme = useMemo(
    () => buildAccentTheme(store?.settings.accent_color || store?.tenant.primary_color),
    [store?.settings.accent_color, store?.tenant.primary_color]
  );
  usePetPageMeta(store ? slug : "", store?.tenant.name, theme.accent);

  // As variáveis de cor também vão para o <html>: modais do kit (iOS "como instalar", cancelamento) abrem fora desta árvore.
  useEffect(() => {
    const vars = themeVars(theme);
    const root = document.documentElement;
    Object.entries(vars).forEach(([k, v]) => root.style.setProperty(k, v));
    return () => Object.keys(vars).forEach((k) => root.style.removeProperty(k));
  }, [theme]);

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

  const eligiblePros = useCallback(
    (s: PetServiceItem | null) =>
      !s || !store ? [] : store.professionals.filter((p) => !Array.isArray(p.service_ids) || p.service_ids.includes(s.id)),
    [store]
  );
  const pros = eligiblePros(service);
  const hasProStep = service ? pros.length > 0 : (store?.professionals.length || 0) > 0;
  const stepKeys: StepKey[] = hasProStep ? ["service", "professional", "datetime", "details", "review"] : ["service", "datetime", "details", "review"];

  // Foco e rolagem ao trocar de etapa (o título da etapa recebe o foco para o leitor de tela anunciar)
  useEffect(() => {
    window.scrollTo({ top: 0 });
    document.getElementById("pb-step-title")?.focus({ preventScroll: true });
  }, [step, result, consultCode]);

  const whatsapp = whatsappLink(store?.tenant.whatsapp);
  const rootStyle = themeVars(theme) as React.CSSProperties;

  const shell = (children: React.ReactNode) => (
    <ToastProvider>
      <div style={rootStyle} className="pb-root min-h-dvh w-full overflow-x-clip font-sans">
        {children}
        <footer className="flex items-center justify-center gap-1.5 px-4 pb-6 pt-2 text-xs text-stone-600">
          <PawPrint className="h-3.5 w-3.5" aria-hidden="true" /> Agendamento online
        </footer>
      </div>
    </ToastProvider>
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
      <main>
        <BookingHeader tenant={tenant} settings={{ ...settings, page_intro: null }} />
        <StateScreen
          kind="disabled"
          title="Agenda indisponível no momento"
          text="Esta loja não está recebendo agendamentos online agora. Fale diretamente com a gente para marcar seu horário."
          whatsappHref={whatsapp}
        />
      </main>
    );
  }

  const resetFlow = () => {
    setStep("service");
    setService(null);
    setProfessionalId(null);
    setDate("");
    setTime("");
    setNotice("");
    setSubmitError("");
    setErrors({});
    setAttempted(false);
    setResult(null);
    setForm((f) => ({ ...f, notes: "" }));
    if (consultCode) navigate(basePath);
  };

  // Tela de consulta/cancelamento
  if (consultCode) {
    return shell(
      <main>
        <BookingHeader tenant={tenant} settings={settings} variant="compact" />
        <ManageAppointment slug={slug} code={consultCode} tenant={tenant} cancelLimitHours={settings.cancel_limit_hours} onNew={resetFlow} />
      </main>
    );
  }

  if (result) {
    return shell(
      <main>
        <BookingHeader tenant={tenant} settings={settings} variant="compact" />
        <SuccessScreen
          booking={result.booking}
          tenant={tenant}
          petName={result.petName}
          serviceName={result.serviceName}
          onManage={() => navigate(`${basePath}/consulta/${result.booking.code}`)}
          onNew={resetFlow}
        />
        <div className="mx-auto w-full max-w-xl px-4 pb-6 sm:px-6">
          <InstallBanner storeName={tenant.name} logoUrl={tenant.logo_url} />
        </div>
      </main>
    );
  }

  // ─── Navegação entre etapas ────────────────────────────────────────────────
  const idx = Math.max(0, stepKeys.indexOf(step));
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
      setNotice("");
      setProfessionalId(null);
    }
    setService(s);
    setForm((f) => (!f.species && (s.species === "dog" || s.species === "cat") ? { ...f, species: s.species } : f));
  };

  const pickProfessional = (id: number | null) => {
    if (id !== professionalId) {
      setDate("");
      setTime("");
      setNotice("");
    }
    setProfessionalId(id);
  };

  const patchForm = (patch: Partial<PetFormData>) => {
    setForm((f) => ({ ...f, ...patch }));
    setErrors((e) => {
      const next = { ...e };
      (Object.keys(patch) as (keyof PetFormData)[]).forEach((k) => delete next[k]);
      return next;
    });
  };

  // Validação no campo ao sair dele (a mensagem some assim que o campo muda)
  const blurField = (k: keyof PetFormData) => {
    const e = validateForm(form);
    setErrors((prev) => {
      const next = { ...prev };
      if (e[k]) next[k] = e[k];
      else delete next[k];
      return next;
    });
  };

  const continueDetails = () => {
    const e = validateForm(form);
    setErrors(e);
    setAttempted(true);
    if (Object.keys(e).length === 0) {
      setSubmitError("");
      setStep("review");
    } else {
      setTimeout(() => {
        const el = document.querySelector<HTMLElement>('[aria-invalid="true"]');
        const target = el?.matches('[role="radiogroup"]') ? el.querySelector<HTMLElement>('[role="radio"]') : el;
        target?.focus({ preventScroll: true });
        target?.scrollIntoView({ block: "center", behavior: reduced ? "auto" : "smooth" });
      }, 50);
    }
  };

  const professionalName = !hasProStep ? undefined : store.professionals.find((p) => p.id === professionalId)?.name || null;
  const price = service ? priceFor(service, form.size) : 0;
  const summary: SummaryData = {
    service,
    price: service && hasSizePricing(service) && !form.size ? minPrice(service) : price,
    priceFrom: !!service && hasSizePricing(service) && !form.size,
    professionalName,
    date,
    time,
    form,
  };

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
      if (remember) {
        saveForm({
          tutor_name: form.tutor_name.trim(),
          tutor_phone: form.tutor_phone,
          tutor_email: form.tutor_email.trim(),
          pet_name: form.pet_name.trim(),
          species: form.species,
          breed: form.breed.trim(),
          size: form.size,
        });
      } else {
        clearSavedForm();
      }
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

  const goNext = () => {
    if (step === "service" && service) setStep(pros.length > 0 ? "professional" : "datetime");
    else if (step === "professional") setStep("datetime");
    else if (step === "datetime" && date && time) setStep("details");
    else if (step === "review") confirm();
  };

  const action = {
    service: { label: "Continuar", disabled: !service, hint: "Escolha um serviço para continuar" },
    professional: { label: "Continuar", disabled: false, hint: "" },
    datetime: { label: "Continuar", disabled: !date || !time, hint: !date ? "Escolha um dia no calendário" : "Agora escolha um horário" },
    details: { label: "Revisar agendamento", shortLabel: "Revisar", disabled: false, hint: "" },
    review: { label: "Confirmar agendamento", shortLabel: "Confirmar", disabled: false, hint: "" },
  }[step] as { label: string; shortLabel?: string; disabled: boolean; hint: string };

  const heading = STEP_HEADING[step];
  const transition = reduced ? { duration: 0 } : { duration: 0.18, ease: "easeOut" as const };

  return shell(
    <>
      {step === "service" && <BookingHeader tenant={tenant} settings={settings} />}
      <Stepper
        labels={stepKeys.map((k) => STEP_LABEL[k])}
        shortLabels={stepKeys.map((k) => STEP_SHORT[k])}
        current={idx}
        storeName={tenant.name}
        logoUrl={tenant.logo_url}
        onBack={idx > 0 ? goBack : undefined}
        onJump={(i) => setStep(stepKeys[i])}
      />
      <main className="mx-auto w-full max-w-[1120px] px-4 pb-36 pt-5 sm:px-6 sm:pt-7 lg:grid lg:grid-cols-[minmax(0,1fr)_360px] lg:items-start lg:gap-10 lg:pb-12">
        <div className="min-w-0">
          {step === "service" && <InstallBanner storeName={tenant.name} logoUrl={tenant.logo_url} />}
          <StepHeading id="pb-step-title" title={heading.title} help={heading.help} />
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={step}
              initial={reduced ? false : { opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reduced ? undefined : { opacity: 0, y: -6 }}
              transition={transition}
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
                  whatsappHref={whatsapp}
                  onChange={(d, t) => {
                    // O aviso do "horário acabou de ser preenchido" some ao escolher outro horário ou outro dia.
                    if (t || d !== date) setNotice("");
                    setDate(d);
                    setTime(t);
                  }}
                />
              )}
              {step === "details" && service && (
                <DetailsStep
                  form={form}
                  onChange={patchForm}
                  onBlurField={blurField}
                  onSubmit={continueDetails}
                  service={service}
                  errors={errors}
                  attempted={attempted}
                  remember={remember}
                  onRemember={setRemember}
                />
              )}
              {step === "review" && service && (
                <ReviewStep
                  summary={summary}
                  autoConfirm={settings.auto_confirm}
                  cancelLimitHours={settings.cancel_limit_hours}
                  error={submitError}
                  onEdit={(k) => setStep(k === "professional" && pros.length === 0 ? "service" : k)}
                />
              )}
            </motion.div>
          </AnimatePresence>

          <ActionBar
            summary={summary}
            label={action.label}
            shortLabel={action.shortLabel}
            disabled={action.disabled}
            hint={action.hint}
            submitting={submitting}
            confirm={step === "review"}
            formId={step === "details" ? "pb-details-form" : undefined}
            onNext={goNext}
            onBack={idx > 0 ? goBack : undefined}
          />
        </div>

        <aside className="hidden lg:block" aria-label="Resumo do agendamento">
          <div className="sticky top-24">
            <BookingSummary data={summary} variant={step === "review" ? "review" : "aside"} onEdit={(k) => setStep(k === "professional" && pros.length === 0 ? "service" : k)} />
          </div>
        </aside>
      </main>
    </>
  );
}
