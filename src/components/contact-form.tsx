"use client";

import { ArrowUpRight } from "@/components/icons";
import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  contactSchema,
  serviceOptions,
  siteTypeOptions,
  goalOptions,
  startingPointOptions,
  designVibeOptions,
  featureOptions,
  timelineOptions,
} from "@/lib/contact-schema";
import {
  PREFILL_STORAGE_KEY,
  PREFILL_EVENT,
  prefillSchema,
  normalizePrefill,
} from "@/lib/contact-prefill";
import { ArrowRight, Check } from "./icons";
import { Select } from "./select";
import { cn } from "@/lib/utils";
import { useExperienceMotion } from "./experience/motion-preferences";
import "./contact-stepper.css";
import Stepper, { Step } from "./react-bits/Stepper/Stepper";
import SpecularButton from "./react-bits/SpecularButton/SpecularButton";

import Link from "next/link";
import { projectTypes } from "@/content/estimator";
import { priceFor, itemPrice, commercialTerms } from "@/lib/pricing";
import { BudgetPicker } from "./budget-picker";
import { legacyProjectLabels } from "@/content/project-types";
import { recordAcceptedEnquiry } from "@/lib/analytics-leads";
const CONTACT_DRAFT = "tc-contact-draft-v1";

const OTHER = "Other";

type Status = "idle" | "submitting" | "success" | "error";

const fieldBase =
  "w-full rounded-[10px] border border-grid bg-paper px-4 py-3 text-[0.95rem] text-ink placeholder:text-slate/70 focus-visible:border-blueprint";

export function ContactForm() {
  const { enabled } = useExperienceMotion();
  const params = useSearchParams();
  const preset = params.get("service") ?? "";
  const presetValid = serviceOptions.some((o) => o.value === preset);

  const [status, setStatus] = useState<Status>("idle");
  const [formError, setFormError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [prefilled, setPrefilled] = useState(false);
  const [briefStep, setBriefStep] = useState(1);
  const [draftReady, setDraftReady] = useState(false);
  const [draftRevision, setDraftRevision] = useState(0);

  // Select defaults (keyed remount lets a post-mount prefill take effect).
  const [serviceDefault, setServiceDefault] = useState(
    presetValid ? preset : "",
  );
  const [budgetDefault, setBudgetDefault] = useState("");

  // Project-brief state
  const [siteType, setSiteType] = useState("");
  const [goal, setGoal] = useState("");
  const [startingPoint, setStartingPoint] = useState("");
  const [designVibe, setDesignVibe] = useState("");
  const [timeline, setTimeline] = useState("");
  const [features, setFeatures] = useState<string[]>([]);
  // Free-text for "Other" selections
  const [siteTypeOther, setSiteTypeOther] = useState("");
  const [goalOther, setGoalOther] = useState("");
  const [featureOther, setFeatureOther] = useState("");

  const formRef = useRef<HTMLFormElement>(null);
  const messageRef = useRef<HTMLTextAreaElement>(null);
  const submissionInFlight = useRef(false);

  useEffect(() => {
    const apply = (raw: unknown) => {
      const parsed = prefillSchema.safeParse(raw);
      if (!parsed.success) return;
      const n = normalizePrefill(parsed.data);
      for (const [key, value] of Object.entries(n.text)) {
        const input = formRef.current?.elements.namedItem(key);
        if (
          value &&
          (input instanceof HTMLInputElement ||
            input instanceof HTMLTextAreaElement)
        )
          input.value = value;
      }
      if (n.service) setServiceDefault(n.service);
      if (n.budget) setBudgetDefault(n.budget);
      setSiteType(n.siteType);
      setSiteTypeOther(n.siteTypeOther);
      setGoal(n.goal);
      setGoalOther(n.goalOther);
      setStartingPoint(n.startingPoint);
      setDesignVibe(n.designVibe);
      setTimeline(n.timeline);
      setFeatures(n.features);
      setFeatureOther(n.featureOther);
    };
    try {
      apply(JSON.parse(sessionStorage.getItem(CONTACT_DRAFT) ?? "null"));
    } catch {
      /* Optional draft. */
    }
    try {
      const fragment = window.location.hash.startsWith("#brief=")
        ? decodeURIComponent(window.location.hash.slice(7))
        : null;
      let legacy: string | null = null;
      try {
        legacy = sessionStorage.getItem("tcs-estimate");
      } catch {
        /* Fragment works independently of storage. */
      }
      const raw = fragment ?? legacy;
      if (raw) {
        const data = JSON.parse(raw);
        apply({
          ...data,
          siteType: legacyProjectLabels[data.siteType] ?? data.siteType,
          message: data.message ?? data.summary,
        });
        if (fragment)
          window.history.replaceState(
            null,
            "",
            window.location.pathname + window.location.search,
          );
        if (legacy) sessionStorage.removeItem("tcs-estimate");
      }
    } catch {
      /* Ignore malformed or unavailable storage. */
    }
    setDraftReady(true);
  }, []);

  useEffect(() => {
    if (!draftReady || status === "success") return;
    const data = new FormData(formRef.current!);
    const draft = {
      name: data.get("name"),
      email: data.get("email"),
      company: data.get("company"),
      inspiration: data.get("inspiration"),
      message: data.get("message"),
      service: serviceDefault,
      budget: budgetDefault,
      siteType: siteType === OTHER ? siteTypeOther : siteType,
      goal: goal === OTHER ? goalOther : goal,
      startingPoint,
      designVibe,
      timeline,
      features: [
        ...features.filter((item) => item !== OTHER),
        ...(features.includes(OTHER) && featureOther ? [featureOther] : []),
      ],
    };
    try {
      sessionStorage.setItem(CONTACT_DRAFT, JSON.stringify(draft));
    } catch {
      /* Form still works without storage. */
    }
  }, [
    draftReady,
    draftRevision,
    status,
    serviceDefault,
    budgetDefault,
    siteType,
    siteTypeOther,
    goal,
    goalOther,
    startingPoint,
    designVibe,
    timeline,
    features,
    featureOther,
  ]);

  // Prefill from the AI assistant. It fills what the visitor told it and
  // leaves the rest blank; the visitor reviews and submits themselves.
  const applyPrefill = useCallback(() => {
    let raw: string | null = null;
    try {
      raw = sessionStorage.getItem(PREFILL_STORAGE_KEY);
      if (!raw) return;
      sessionStorage.removeItem(PREFILL_STORAGE_KEY);
    } catch {
      return;
    }
    let data: unknown;
    try {
      data = JSON.parse(raw);
    } catch {
      return;
    }
    const parsed = prefillSchema.safeParse(data);
    if (!parsed.success) return;
    const n = normalizePrefill(parsed.data);

    const form = formRef.current;
    if (form) {
      const setValue = (name: string, value: string) => {
        if (!value) return;
        const el = form.elements.namedItem(name);
        if (
          el instanceof HTMLInputElement ||
          el instanceof HTMLTextAreaElement
        ) {
          el.value = value;
        }
      };
      setValue("name", n.text.name);
      setValue("email", n.text.email);
      setValue("company", n.text.company);
      setValue("inspiration", n.text.inspiration);
    }
    if (n.text.message && messageRef.current) {
      messageRef.current.value = n.text.message;
    }
    if (n.service) setServiceDefault(n.service);
    if (n.budget) setBudgetDefault(n.budget);
    if (n.siteType) setSiteType(n.siteType);
    if (n.siteTypeOther) setSiteTypeOther(n.siteTypeOther);
    if (n.goal) setGoal(n.goal);
    if (n.goalOther) setGoalOther(n.goalOther);
    if (n.startingPoint) setStartingPoint(n.startingPoint);
    if (n.designVibe) setDesignVibe(n.designVibe);
    if (n.timeline) setTimeline(n.timeline);
    if (n.features.length) setFeatures(n.features);
    if (n.featureOther) setFeatureOther(n.featureOther);

    setDraftRevision((revision) => revision + 1);
    setPrefilled(true);
    // Bring the form into view under the sticky header.
    setTimeout(
      () =>
        formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }),
      50,
    );
  }, []);

  useEffect(() => {
    applyPrefill();
    window.addEventListener(PREFILL_EVENT, applyPrefill);
    return () => window.removeEventListener(PREFILL_EVENT, applyPrefill);
  }, [applyPrefill]);

  function resolve(selected: string, other: string) {
    return selected === OTHER ? other.trim() : selected;
  }

  function goStep(nextStep: number) {
    if (status === "submitting") return;
    if (nextStep > 1 && formRef.current) {
      const data = Object.fromEntries(new FormData(formRef.current));
      const result = contactSchema
        .pick({ name: true, email: true, service: true })
        .safeParse(data);
      if (!result.success) {
        const errors: Record<string, string> = {};
        for (const [key, values] of Object.entries(
          result.error.flatten().fieldErrors,
        )) {
          if (values?.[0]) errors[key] = values[0];
        }
        setFieldErrors(errors);
        setBriefStep(1);
        requestAnimationFrame(() =>
          document.getElementById(Object.keys(errors)[0])?.focus(),
        );
        return;
      }
    }
    setFieldErrors({});
    setBriefStep(nextStep);
    requestAnimationFrame(() => {
      formRef.current
        ?.querySelector<HTMLElement>("[data-step-active]")
        ?.focus({ preventScroll: true });
      formRef.current?.scrollIntoView({
        behavior: enabled ? "smooth" : "auto",
        block: "start",
      });
    });
  }

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (submissionInFlight.current) return;
    if (briefStep < 3) {
      goStep(briefStep + 1);
      return;
    }
    setStatus("submitting");
    setFormError(null);
    setFieldErrors({});

    const form = e.currentTarget;
    const fd = new FormData(form);

    const resolvedFeatures = [
      ...features.filter((f) => f !== OTHER),
      ...(features.includes(OTHER) && featureOther.trim()
        ? [featureOther.trim()]
        : []),
    ];

    const payload = {
      name: String(fd.get("name") ?? ""),
      email: String(fd.get("email") ?? ""),
      company: String(fd.get("company") ?? ""),
      service: String(fd.get("service") ?? ""),
      budget: String(fd.get("budget") ?? ""),
      siteType: resolve(siteType, siteTypeOther),
      goal: resolve(goal, goalOther),
      startingPoint,
      designVibe,
      features: resolvedFeatures,
      timeline,
      inspiration: String(fd.get("inspiration") ?? ""),
      message: String(fd.get("message") ?? ""),
      website: String(fd.get("website") ?? ""),
    };

    const parsed = contactSchema.safeParse(payload);
    if (!parsed.success) {
      const flat = parsed.error.flatten().fieldErrors;
      const next: Record<string, string> = {};
      for (const [k, v] of Object.entries(flat)) {
        if (v && v[0]) next[k] = v[0];
      }
      setFieldErrors(next);
      if (next.name || next.email || next.service) setBriefStep(1);
      setStatus("error");
      setFormError("Please check the highlighted fields.");
      return;
    }

    submissionInFlight.current = true;
    const submissionPage = window.location.href;
    try {
      const res = await fetch("/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(parsed.data),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        if (json.fields) {
          const next: Record<string, string> = {};
          for (const [k, v] of Object.entries(
            json.fields as Record<string, string[]>,
          )) {
            if (v && v[0]) next[k] = v[0];
          }
          setFieldErrors(next);
          if (next.name || next.email || next.service) setBriefStep(1);
        }
        setStatus("error");
        setFormError(json.error ?? "Something went wrong. Please try again.");
        return;
      }
      recordAcceptedEnquiry(json, submissionPage);
      setStatus("success");
      try {
        sessionStorage.removeItem(CONTACT_DRAFT);
        sessionStorage.removeItem("tc-planner-draft-v1");
      } catch {
        /* Optional storage. */
      }
      setBriefStep(1);
      form.reset();
      setPrefilled(false);
      setServiceDefault("");
      setBudgetDefault("");
      setSiteType("");
      setGoal("");
      setStartingPoint("");
      setDesignVibe("");
      setTimeline("");
      setFeatures([]);
      setSiteTypeOther("");
      setGoalOther("");
      setFeatureOther("");
    } catch {
      setStatus("error");
      setFormError("Network error. Please try again or email us directly.");
    } finally {
      submissionInFlight.current = false;
    }
  }

  if (status === "success") {
    return (
      <div className="card flex flex-col items-start gap-4 p-8">
        <span className="flex h-12 w-12 items-center justify-center rounded-full border border-verified text-verified">
          <Check className="h-6 w-6" />
        </span>
        <h2 className="display-h3 text-[1.4rem]">Brief received</h2>
        <p className="lead">
          Thanks, that gives us a clear picture. Expect a reply within 24 hours,
          and if it&apos;s a build, a tailored proposal once we have reviewed
          the brief.
        </p>
        <button
          type="button"
          onClick={() => setStatus("idle")}
          className="btn-secondary"
        >
          Send another message
        </button>
      </div>
    );
  }

  return (
    <form
      ref={formRef}
      onSubmit={onSubmit}
      onInput={() => setDraftRevision((revision) => revision + 1)}
      noValidate
      aria-label="Project enquiry form"
      className="card project-brief-form p-7 sm:p-8"
    >
      {/* Honeypot, hidden from users, visible to bots */}
      <div
        aria-hidden
        className="absolute left-[-9999px] h-0 w-0 overflow-hidden"
      >
        <label htmlFor="website">Leave this empty</label>
        <input
          id="website"
          name="website"
          type="text"
          tabIndex={-1}
          autoComplete="off"
        />
      </div>

      {prefilled && (
        <div className="mb-6 flex items-start gap-3 rounded-[10px] border border-blueprint/40 bg-blueprint/5 p-4">
          <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-blueprint/10 text-blueprint">
            <Check className="h-3.5 w-3.5" />
          </span>
          <div>
            <p className="text-[0.9rem] font-semibold text-ink">
              TrustCode AI filled this in from your chat.
            </p>
            <p className="mt-1 text-[0.85rem] leading-relaxed text-slate">
              Please read through each field, complete anything left blank, and
              edit anything you&apos;d like to change. Nothing is sent until you
              press <span className="font-medium text-ink">Send brief</span>.
            </p>
          </div>
        </div>
      )}

      <div className="mb-6 rounded-[10px] border border-grid bg-surface p-5">
        <h2 className="font-semibold">Starting price guide</h2>
        {(() => {
          const type = projectTypes.find((item) => item.label === siteType);
          const selectedPrice = type ? priceFor(type.id) : null;
          return (
            <div className="mt-3 grid gap-2 text-[0.9rem]">
              {(selectedPrice
                ? [selectedPrice]
                : [
                    priceFor("landing-page")!,
                    priceFor("online-store")!,
                    priceFor("app-platform")!,
                  ]
              ).map((item) => (
                <p key={item.id}>
                  {item.title}: <strong>{itemPrice(item)}</strong>
                </p>
              ))}
            </div>
          );
        })()}
        <p className="mt-4 text-[0.78rem] leading-relaxed text-slate">
          {commercialTerms.disclaimer}
        </p>
        <Link
          className="mt-3 inline-block text-[0.85rem] text-blueprint"
          href="/services#pricing"
        >
          See all prices <ArrowUpRight />
        </Link>
      </div>
      <div className="grid gap-5">
        <Stepper
          step={briefStep}
          onStepChange={goStep}
          showFooter={false}
          keepMounted
          motionEnabled={enabled}
          transition="fade"
          disableStepIndicators={status === "submitting"}
          frame={false}
          radius={16}
          width="100%"
          className="contact-stepper"
          accentColor="#b8d0ff"
          aria-label="Project brief steps"
        >
          <Step title="About you">
            <p className="brief-step-intro">
              A good collaboration starts with a hello.
            </p>
            <div className="brief-step-fields">
              <Field label="Name" name="name" error={fieldErrors.name} required>
                <input
                  id="name"
                  name="name"
                  type="text"
                  autoComplete="name"
                  className={fieldBase}
                  placeholder="Your name"
                />
              </Field>

              <div className="grid gap-5 sm:grid-cols-2">
                <Field
                  label="Email"
                  name="email"
                  error={fieldErrors.email}
                  required
                >
                  <input
                    id="email"
                    name="email"
                    type="email"
                    autoComplete="email"
                    className={fieldBase}
                    placeholder="you@company.com"
                  />
                </Field>
                <Field
                  label="Company"
                  name="company"
                  error={fieldErrors.company}
                >
                  <input
                    id="company"
                    name="company"
                    type="text"
                    autoComplete="organization"
                    className={fieldBase}
                    placeholder="Optional"
                  />
                </Field>
              </div>

              <div className="grid gap-5 sm:grid-cols-2">
                <Field
                  label="Service"
                  name="service"
                  error={fieldErrors.service}
                  required
                >
                  <Select
                    id="service"
                    name="service"
                    options={serviceOptions}
                    defaultValue={serviceDefault}
                    onValueChange={setServiceDefault}
                    placeholder="Choose a service"
                    aria-invalid={Boolean(fieldErrors.service)}
                  />
                </Field>
                <Field
                  label="Your budget range (optional)"
                  name="budget"
                  error={fieldErrors.budget}
                >
                  <BudgetPicker
                    value={budgetDefault}
                    onChange={setBudgetDefault}
                    invalid={Boolean(fieldErrors.budget)}
                  />
                </Field>
              </div>
            </div>
          </Step>
          <Step title="Your vision">
            <p className="brief-step-intro">
              A few details help us see the bigger picture. This step is
              optional.
            </p>
            <div className="brief-step-fields">
              {/* ---- Project brief ---- */}
              <div className="mt-2 border-t border-grid pt-6">
                <p className="eyebrow">/ project brief</p>
                <p className="mt-2 text-[0.9rem] text-slate">
                  Optional, but the more you share the faster we can scope it.
                  Pick what fits, or choose &ldquo;Other&rdquo; to tell us in
                  your own words.
                </p>
              </div>

              <ChipGroup
                label="What kind of site or product?"
                options={siteTypeOptions}
                value={siteType}
                onChange={setSiteType}
                otherValue={siteTypeOther}
                onOtherChange={setSiteTypeOther}
              />

              <ChipGroup
                label="What's the main goal?"
                options={goalOptions}
                value={goal}
                onChange={setGoal}
                otherValue={goalOther}
                onOtherChange={setGoalOther}
              />

              <ChipGroup
                label="Where are you starting from?"
                options={startingPointOptions}
                value={startingPoint}
                onChange={setStartingPoint}
              />

              <ChipGroup
                label="Design direction"
                options={designVibeOptions}
                value={designVibe}
                onChange={setDesignVibe}
              />

              <ChipMultiGroup
                label="Features you'll likely need"
                options={featureOptions}
                values={features}
                onToggle={(v) =>
                  setFeatures((cur) =>
                    cur.includes(v) ? cur.filter((x) => x !== v) : [...cur, v],
                  )
                }
                otherValue={featureOther}
                onOtherChange={setFeatureOther}
              />

              <ChipGroup
                label="Timeline"
                options={timelineOptions}
                value={timeline}
                onChange={setTimeline}
              />
            </div>
          </Step>
          <Step title="The details">
            <p className="brief-step-intro">
              Tell us what a successful project looks like. Review your answers
              before sending.
            </p>
            <div className="brief-step-fields">
              <Field
                label="Sites or brands you like (inspiration)"
                name="inspiration"
                error={fieldErrors.inspiration}
              >
                <input
                  id="inspiration"
                  name="inspiration"
                  type="text"
                  className={fieldBase}
                  placeholder="Optional, links or names of sites you admire"
                />
              </Field>

              <Field
                label="Anything else / details"
                name="message"
                error={fieldErrors.message}
                required
              >
                <textarea
                  ref={messageRef}
                  id="message"
                  name="message"
                  rows={5}
                  className={fieldBase}
                  placeholder="Tell us what you have in mind, pages, must-haves, anything specific. Where are you now, and what does done look like?"
                />
              </Field>

              {formError && (
                <p role="alert" className="text-[0.85rem] text-red-500">
                  {formError}
                </p>
              )}

              <SpecularButton
                type="submit"
                disabled={status === "submitting"}
                className="btn-primary w-full justify-center disabled:opacity-60 sm:w-auto"
              >
                {status === "submitting" ? "Sending…" : "Send brief"}
                {status !== "submitting" && <ArrowRight className="h-4 w-4" />}
              </SpecularButton>
              <p className="text-[0.78rem] text-slate">
                By sending this you agree we may reply by email. We don&apos;t
                share your details.
              </p>
            </div>
          </Step>
        </Stepper>
        <div className="brief-step-controls">
          {briefStep > 1 ? (
            <button
              type="button"
              className="text-action"
              disabled={status === "submitting"}
              onClick={() => goStep(briefStep - 1)}
            >
              ← Back
            </button>
          ) : (
            <span className="brief-required">* Required details</span>
          )}
          {briefStep < 3 && (
            <SpecularButton
              type="button"
              className="brief-next"
              onClick={() => goStep(briefStep + 1)}
            >
              {briefStep === 2 ? "Continue to details" : "Continue"}{" "}
              <span aria-hidden><ArrowUpRight /></span>
            </SpecularButton>
          )}
        </div>
      </div>
    </form>
  );
}

function chipClass(active: boolean) {
  return cn(
    "rounded-full border px-3.5 py-1.5 text-[0.85rem] transition-colors",
    active
      ? "border-blueprint bg-blueprint text-paper"
      : "border-grid bg-paper text-ink hover:border-blueprint",
  );
}

function ChipGroup({
  label,
  options,
  value,
  onChange,
  otherValue,
  onOtherChange,
}: {
  label: string;
  options: readonly string[];
  value: string;
  onChange: (v: string) => void;
  otherValue?: string;
  onOtherChange?: (v: string) => void;
}) {
  const hasOther = Boolean(onOtherChange);
  // value holds either an option or the OTHER sentinel; resolved at submit.
  const list = hasOther ? [...options, OTHER] : options;

  return (
    <fieldset>
      <legend className="mb-2 block font-mono text-[0.72rem] uppercase tracking-wider text-slate">
        {label}
      </legend>
      <div className="flex flex-wrap gap-2">
        {list.map((opt) => {
          const active = value === opt;
          return (
            <button
              key={opt}
              type="button"
              aria-pressed={active ? "true" : "false"}
              onClick={() => onChange(active ? "" : opt)}
              className={chipClass(active)}
            >
              {opt}
            </button>
          );
        })}
      </div>
      {hasOther && value === OTHER && (
        <input
          type="text"
          value={otherValue}
          onChange={(e) => onOtherChange?.(e.target.value)}
          className={cn(fieldBase, "mt-3")}
          placeholder="Tell us in your own words…"
          autoFocus
        />
      )}
    </fieldset>
  );
}

function ChipMultiGroup({
  label,
  options,
  values,
  onToggle,
  otherValue,
  onOtherChange,
}: {
  label: string;
  options: readonly string[];
  values: string[];
  onToggle: (v: string) => void;
  otherValue: string;
  onOtherChange: (v: string) => void;
}) {
  const list = [...options, OTHER];
  return (
    <fieldset>
      <legend className="mb-2 block font-mono text-[0.72rem] uppercase tracking-wider text-slate">
        {label}
      </legend>
      <div className="flex flex-wrap gap-2">
        {list.map((opt) => {
          const active = values.includes(opt);
          return (
            <button
              key={opt}
              type="button"
              aria-pressed={active ? "true" : "false"}
              onClick={() => onToggle(opt)}
              className={chipClass(active)}
            >
              {opt}
            </button>
          );
        })}
      </div>
      {values.includes(OTHER) && (
        <input
          type="text"
          value={otherValue}
          onChange={(e) => onOtherChange(e.target.value)}
          className={cn(fieldBase, "mt-3")}
          placeholder="Other features…"
          autoFocus
        />
      )}
    </fieldset>
  );
}

function Field({
  label,
  name,
  error,
  required,
  children,
}: {
  label: string;
  name: string;
  error?: string;
  required?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div>
      <label
        htmlFor={name}
        className="mb-2 block font-mono text-[0.72rem] uppercase tracking-wider text-slate"
      >
        {label}
        {required && <span className="text-blueprint"> *</span>}
      </label>
      {children}
      {error && (
        <p className="mt-1.5 text-[0.8rem] text-red-500" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
