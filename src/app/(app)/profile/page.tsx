"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { supabase } from "@/lib/supabase";
import { useRouter } from "next/navigation";
import { ChevronDown, Copy } from "lucide-react";
import {
  isPregnant,
  MIN_AGE,
  Mode,
  MODES,
  planFor,
  ProfileInput,
  Sex,
  Situation,
  SITUATIONS,
  STEP_LEVELS,
} from "@/lib/calculations";
import { localDateString } from "@/lib/date";
import { useI18n } from "@/lib/i18n/client";
import { TKey } from "@/lib/i18n/dictionaries";
import Measurements from "@/components/profile/Measurements";

const inputClass =
  "w-full border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-neutral-900 text-black dark:text-white rounded-lg px-3 py-2 text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-black dark:focus:ring-white transition";

const labelClass = "text-xs text-zinc-500 dark:text-zinc-400";

const num = (v: string) => Number(v.replace(",", "."));

// Supabase returns at most 1000 rows per request: read big tables in pages,
// and filter by ids in chunks so the request URL stays short.
async function fetchAll<T>(
  build: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>
): Promise<T[]> {
  const page = 1000;
  const rows: T[] = [];
  for (let from = 0; ; from += page) {
    const { data, error } = await build(from, from + page - 1);
    if (error) throw error;
    rows.push(...(data || []));
    if (!data || data.length < page) return rows;
  }
}

async function fetchByIds<T>(
  table: string,
  column: string,
  ids: string[]
): Promise<T[]> {
  const rows: T[] = [];
  for (let i = 0; i < ids.length; i += 100) {
    const chunk = ids.slice(i, i + 100);
    rows.push(
      ...(await fetchAll<T>((from, to) =>
        supabase.from(table).select("*").in(column, chunk).range(from, to)
      ))
    );
  }
  return rows;
}

export default function ProfilePage() {
  const router = useRouter();
  const { t, locale } = useI18n();

  const [sex, setSex] = useState<Sex | null>(null);
  const [birthYear, setBirthYear] = useState("");
  const [weight, setWeight] = useState("");
  const [height, setHeight] = useState("");
  const [mode, setMode] = useState<Mode>("maintain");
  const [strength, setStrength] = useState(false);
  const [situation, setSituation] = useState<Situation>("none");
  const [stepsFactor, setStepsFactor] = useState(1.3);
  const [strengthMin, setStrengthMin] = useState("");
  const [otherMin, setOtherMin] = useState("");
  // New profiles get automatic calories; old ones keep the number they typed.
  const [autoCal, setAutoCal] = useState(true);
  const [calories, setCalories] = useState("");
  const [manualProtein, setManualProtein] = useState("");
  const [manualFat, setManualFat] = useState("");
  const [manualCarbs, setManualCarbs] = useState("");

  const [activityOpen, setActivityOpen] = useState(false);
  const [extraOpen, setExtraOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    const loadProfile = async () => {
      const { data: userData } = await supabase.auth.getUser();
      if (!userData.user) {
        router.push("/login");
        return;
      }

      const { data } = await supabase
        .from("profiles")
        .select("*")
        .eq("user_id", userData.user.id)
        .maybeSingle();

      if (data) {
        const str = (v: unknown) => (v === null || v === undefined ? "" : String(v));
        if (data.sex === "male" || data.sex === "female") setSex(data.sex);
        setBirthYear(str(data.birth_year));
        setWeight(str(data.weight));
        setHeight(str(data.height));
        if (MODES.includes(data.mode)) setMode(data.mode);
        setStrength(Boolean(data.strength));
        if (SITUATIONS.includes(data.situation)) setSituation(data.situation);
        if (data.steps_factor) setStepsFactor(Number(data.steps_factor));
        setStrengthMin(data.strength_minutes ? String(data.strength_minutes) : "");
        setOtherMin(data.other_minutes ? String(data.other_minutes) : "");
        setAutoCal(Boolean(data.auto_calories));
        setCalories(str(data.calorie_target));
        setManualProtein(str(data.manual_protein));
        setManualFat(str(data.manual_fat));
        setManualCarbs(str(data.manual_carbs));
      }

      setLoading(false);
    };

    loadProfile();
  }, [router]);

  const weightNum = num(weight);
  const heightNum = num(height);
  const yearNum = num(birthYear);
  const caloriesNum = num(calories);
  const medical = situation === "medical";

  const input: ProfileInput = {
    sex,
    birth_year: yearNum > 1900 ? yearNum : null,
    height: heightNum > 0 ? heightNum : null,
    weight: weightNum > 0 ? weightNum : 0,
    mode,
    strength,
    situation,
    steps_factor: stepsFactor,
    strength_minutes: Math.max(0, Math.round(num(strengthMin) || 0)),
    other_minutes: Math.max(0, Math.round(num(otherMin) || 0)),
    auto_calories: autoCal && !medical,
    calorie_target: caloriesNum > 0 ? caloriesNum : 0,
    manual_protein: num(manualProtein) >= 0 && manualProtein !== "" ? num(manualProtein) : null,
    manual_fat: num(manualFat) >= 0 && manualFat !== "" ? num(manualFat) : null,
    manual_carbs: num(manualCarbs) >= 0 && manualCarbs !== "" ? num(manualCarbs) : null,
  };

  const plan = useMemo(
    () => (weightNum > 0 ? planFor(input) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [JSON.stringify(input)]
  );

  const showPreview = plan && plan.targets.calorie_target > 0;

  const copyPrompt = async () => {
    try {
      await navigator.clipboard.writeText(t("profile.ai.prompt"));
      setMessage(t("profile.ai.copied"));
    } catch {
      window.prompt(t("profile.ai.copyManually"), t("profile.ai.prompt"));
    }
  };

  const handleSave = async () => {
    if (!sex) {
      alert(t("profile.sexRequired"));
      return;
    }
    const age = new Date().getFullYear() - yearNum;
    if (!(yearNum > 1900 && age >= MIN_AGE && age <= 110)) {
      alert(t("profile.birthYearInvalid"));
      return;
    }
    if (!(weightNum > 0)) {
      alert(t("profile.positive"));
      return;
    }
    if (!(heightNum >= 90 && heightNum <= 250)) {
      alert(t("profile.heightInvalid"));
      return;
    }
    if (medical && !(caloriesNum > 0 && input.manual_protein != null && input.manual_fat != null && input.manual_carbs != null)) {
      alert(t("profile.medical.required"));
      return;
    }
    if (!medical && !autoCal && !(caloriesNum > 0)) {
      alert(t("profile.positive"));
      return;
    }
    if (!plan || !(plan.targets.calorie_target > 0)) {
      alert(t("profile.autoNeed"));
      return;
    }

    setSaving(true);
    setMessage(null);

    const { data: userData } = await supabase.auth.getUser();
    if (!userData.user) {
      setSaving(false);
      return;
    }

    const userId = userData.user.id;

    const profileValues = {
      sex,
      birth_year: yearNum,
      weight: weightNum,
      height: heightNum,
      mode,
      strength,
      situation,
      steps_factor: stepsFactor,
      strength_minutes: input.strength_minutes,
      other_minutes: input.other_minutes,
      auto_calories: input.auto_calories,
      calorie_target: Math.round(plan.targets.calorie_target),
      manual_protein: medical ? input.manual_protein : null,
      manual_fat: medical ? input.manual_fat : null,
      manual_carbs: medical ? input.manual_carbs : null,
      updated_at: new Date().toISOString(),
    };

    // Update the profile (or create it for a new account).
    const { data: updated, error: updateError } = await supabase
      .from("profiles")
      .update(profileValues)
      .eq("user_id", userId)
      .select();

    let profileError = updateError;
    if (!updateError && (!updated || updated.length === 0)) {
      const { error: insertError } = await supabase
        .from("profiles")
        .insert({ user_id: userId, ...profileValues });
      profileError = insertError;
    }

    if (profileError) {
      console.error(profileError);
      setSaving(false);
      alert(t("profile.err.save"));
      return;
    }

    if (!medical && !autoCal) setCalories(String(Math.round(plan.targets.calorie_target)));

    // New targets for today and future days. Past days keep the targets
    // they were eaten against.
    const { error: daysError } = await supabase
      .from("days")
      .update(plan.targets)
      .eq("user_id", userId)
      .gte("date", localDateString());

    setSaving(false);

    if (daysError) {
      console.error(daysError);
      alert(t("profile.err.days"));
      return;
    }

    setMessage(t("common.saved"));
  };

  const handleExport = async () => {
    const { data: userData } = await supabase.auth.getUser();
    if (!userData.user) return;
    const userId = userData.user.id;

    setExporting(true);
    try {
      const { data: profile } = await supabase
        .from("profiles")
        .select("*")
        .eq("user_id", userId)
        .maybeSingle();

      const byUser = <T,>(table: string) =>
        fetchAll<T>((from, to) =>
          supabase.from(table).select("*").eq("user_id", userId).range(from, to)
        );

      const products = await byUser<{ id: string }>("products");
      const days = await byUser<{ id: string }>("days");
      const meals = await fetchByIds<{ id: string }>("meals", "day_id", days.map((d) => d.id));
      const mealItems = await fetchByIds("meal_items", "meal_id", meals.map((m) => m.id));

      const exportObject = {
        profile,
        products,
        days,
        meals,
        mealItems,
        exported_at: new Date().toISOString(),
      };

      const blob = new Blob([JSON.stringify(exportObject, null, 2)], {
        type: "application/json",
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `nutrition-tracker-backup-${localDateString()}.json`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      console.error(err);
      alert(t("profile.err.export"));
    } finally {
      setExporting(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        {t("common.loading")}
      </div>
    );
  }

  const fmt = (n: number) => Math.round(n).toLocaleString(locale);

  const segment = (active: boolean, disabled = false) =>
    `flex-1 min-w-0 px-1 py-2 text-sm truncate transition ${
      active
        ? "bg-zinc-200 dark:bg-neutral-800 text-black dark:text-white font-medium"
        : "bg-transparent text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-neutral-900"
    } ${disabled ? "opacity-40 cursor-not-allowed hover:bg-transparent" : ""}`;
  const segmentRow =
    "flex rounded-lg border border-zinc-300 dark:border-zinc-700 overflow-hidden divide-x divide-zinc-300 dark:divide-zinc-700";
  const note = "text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed";
  const warn = "text-xs text-amber-700 dark:text-amber-400 leading-relaxed";

  const situations = SITUATIONS.filter((s) => sex === "female" || !(isPregnant(s) || s === "lactating"));

  return (
    <div className="min-h-screen bg-background text-foreground">
      <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-8">
        <div className="border border-zinc-200 dark:border-zinc-800 rounded-xl p-6 bg-white dark:bg-neutral-950 space-y-5">
          <h1 className="text-xl font-semibold tracking-tight">{t("profile.title")}</h1>

          <div className="space-y-1.5">
            <label className={labelClass}>{t("profile.calc.sex")}</label>
            <div className={segmentRow}>
              {(["male", "female"] as const).map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => {
                    setSex(s);
                    if (s === "male" && (isPregnant(situation) || situation === "lactating")) setSituation("none");
                  }}
                  className={segment(sex === s)}
                >
                  {t(s === "male" ? "profile.sex.male" : "profile.sex.female")}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div className="space-y-1.5">
              <label className={labelClass}>{t("profile.birthYear")}</label>
              <input
                inputMode="numeric"
                value={birthYear}
                placeholder="1990"
                onChange={(e) => setBirthYear(e.target.value.replace(/[^\d]/g, "").slice(0, 4))}
                className={inputClass}
              />
            </div>
            <div className="space-y-1.5">
              <label className={labelClass}>{t("profile.weight")}</label>
              <input
                inputMode="decimal"
                value={weight}
                onChange={(e) => setWeight(e.target.value)}
                className={inputClass}
              />
            </div>
            <div className="space-y-1.5">
              <label className={labelClass}>{t("profile.height")}</label>
              <input
                inputMode="numeric"
                value={height}
                onChange={(e) => setHeight(e.target.value)}
                className={inputClass}
              />
            </div>
          </div>

          {!medical && (
            <>
              <div className="space-y-1.5">
                <label className={labelClass}>{t("profile.mode")}</label>
                <div className={segmentRow}>
                  {MODES.map((m) => {
                    const disabled = m === "cut" && !!plan?.goalBlocked;
                    return (
                      <button
                        key={m}
                        type="button"
                        disabled={disabled}
                        onClick={() => setMode(m)}
                        className={segment((plan?.mode ?? mode) === m, disabled)}
                      >
                        {t(`profile.mode.${m}` as TKey)}
                      </button>
                    );
                  })}
                </div>
                {plan?.goalBlocked && (
                  <p className={note}>{t(`profile.block.${plan.goalBlocked}` as TKey)}</p>
                )}
              </div>

              <div className="space-y-1.5">
                <label className={labelClass} title={t("profile.strength.hint")}>
                  {t("profile.strength")}
                </label>
                <div className={segmentRow}>
                  {[false, true].map((v) => (
                    <button
                      key={String(v)}
                      type="button"
                      title={t("profile.strength.hint")}
                      onClick={() => setStrength(v)}
                      className={segment(strength === v)}
                    >
                      {t(v ? "profile.strength.yes" : "profile.strength.no")}
                    </button>
                  ))}
                </div>
              </div>

              <Disclosure
                open={activityOpen}
                onToggle={() => setActivityOpen((v) => !v)}
                title={t("profile.activityCalories")}
                summary={
                  autoCal
                    ? plan?.autoCalories
                      ? `${fmt(plan.autoCalories)} ${t("unit.kcal")} · ${t("profile.calMode.auto")}`
                      : t("profile.calMode.auto")
                    : `${caloriesNum > 0 ? fmt(caloriesNum) : "—"} ${t("unit.kcal")} · ${t("profile.calMode.manual")}`
                }
              >
                <div className="space-y-1.5">
                  <label className={labelClass}>{t("profile.calc.steps")}</label>
                  <select
                    value={stepsFactor}
                    onChange={(e) => setStepsFactor(Number(e.target.value))}
                    className={inputClass}
                  >
                    {STEP_LEVELS.map((l) => (
                      <option key={l.factor} value={l.factor}>
                        {l.label}
                      </option>
                    ))}
                  </select>
                  <p className="text-xs text-zinc-400">{t("profile.calc.stepsHint")}</p>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label className={labelClass}>{t("profile.calc.strength")}</label>
                    <input
                      inputMode="numeric"
                      value={strengthMin}
                      placeholder="0"
                      onChange={(e) => setStrengthMin(e.target.value)}
                      className={inputClass}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className={labelClass}>{t("profile.calc.other")}</label>
                    <input
                      inputMode="numeric"
                      value={otherMin}
                      placeholder="0"
                      onChange={(e) => setOtherMin(e.target.value)}
                      className={inputClass}
                    />
                  </div>
                </div>
                <p className="text-xs text-zinc-400">{t("profile.calc.otherHint")}</p>

                <div className="space-y-1.5">
                  <label className={labelClass}>{t("profile.calorieTarget")}</label>
                  <div className={segmentRow}>
                    <button type="button" onClick={() => setAutoCal(true)} className={segment(autoCal)}>
                      {t("profile.calMode.auto")}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (autoCal && plan?.autoCalories) setCalories(String(plan.autoCalories));
                        setAutoCal(false);
                      }}
                      className={segment(!autoCal)}
                    >
                      {t("profile.calMode.manual")}
                    </button>
                  </div>
                  {autoCal ? (
                    <p className={note}>
                      {plan?.autoCalories ? t("profile.autoNote2") : t("profile.autoNeed")}
                    </p>
                  ) : (
                    <>
                      <input
                        inputMode="numeric"
                        value={calories}
                        onChange={(e) => setCalories(e.target.value)}
                        className={inputClass}
                      />
                      <p className={note}>
                        {plan?.autoCalories
                          ? t("profile.manualHint", { kcal: fmt(plan.autoCalories) })
                          : t("profile.calc.note")}{" "}
                        <button
                          type="button"
                          onClick={copyPrompt}
                          className="inline-flex items-center gap-1 underline underline-offset-2 hover:text-foreground"
                        >
                          <Copy size={12} strokeWidth={1.75} />
                          {t("profile.ai.link")}
                        </button>
                      </p>
                    </>
                  )}
                </div>
              </Disclosure>
            </>
          )}

          <Disclosure
            open={extraOpen || medical}
            onToggle={() => setExtraOpen((v) => !v)}
            title={t("profile.situation")}
            summary={t(`profile.situation.${situation}` as TKey)}
          >
            <select
              value={situation}
              onChange={(e) => setSituation(e.target.value as Situation)}
              className={inputClass}
            >
              {situations.map((s) => (
                <option key={s} value={s}>
                  {t(`profile.situation.${s}` as TKey)}
                </option>
              ))}
            </select>
            {medical && (
              <>
                <p className={note}>{t("profile.medical.note")}</p>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  {(
                    [
                      ["profile.calorieTarget", calories, setCalories],
                      ["nutrient.protein", manualProtein, setManualProtein],
                      ["nutrient.fat", manualFat, setManualFat],
                      ["nutrient.carbs", manualCarbs, setManualCarbs],
                    ] as const
                  ).map(([label, value, set]) => (
                    <div key={label} className="space-y-1.5">
                      <label className={labelClass}>{t(label)}</label>
                      <input
                        inputMode="decimal"
                        value={value}
                        onChange={(e) => set(e.target.value)}
                        className={inputClass}
                      />
                    </div>
                  ))}
                </div>
              </>
            )}
          </Disclosure>

          {showPreview && plan && (
            <div className="rounded-lg bg-zinc-50 dark:bg-neutral-900/50 px-3 py-2.5 text-sm space-y-1.5">
              <div className={labelClass}>{t("profile.preview")}</div>
              <div className="font-medium tabular-nums">
                {fmt(plan.targets.calorie_target)} {t("unit.kcal")} · {t("nutrient.protein")}{" "}
                {fmt(plan.targets.protein_target)} {t("unit.g")} · {t("nutrient.fat")}{" "}
                {fmt(plan.targets.fat_target)} {t("unit.g")} · {t("nutrient.carbs")}{" "}
                {fmt(plan.targets.carb_target)} {t("unit.g")}
              </div>
              {plan.lowCarbs && <p className={warn}>{t("profile.lowCarbs")}</p>}
              {plan.suggestStrength && <p className={note}>{t("profile.suggestStrength")}</p>}
            </div>
          )}

          <p className={note}>
            {t("profile.disclaimer")}{" "}
            <Link href="/terms" className="underline underline-offset-2 hover:text-foreground">
              {t("terms.title")}
            </Link>
          </p>

          {message && (
            <p className="text-sm text-emerald-600 dark:text-emerald-400">{message}</p>
          )}

          <button
            onClick={handleSave}
            disabled={saving}
            className="w-full bg-black text-white hover:bg-zinc-800 dark:bg-white dark:text-black dark:hover:bg-zinc-200 py-2 rounded-lg text-sm transition disabled:opacity-50"
          >
            {saving ? t("common.saving") : t("common.save")}
          </button>
          <button
            onClick={handleExport}
            disabled={exporting}
            className="w-full border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-neutral-900 text-black dark:text-white py-2 rounded-lg text-sm hover:bg-zinc-100 dark:hover:bg-neutral-800 transition disabled:opacity-50"
          >
            {exporting ? t("auth.wait") : t("profile.export")}
          </button>
        </div>

        <Measurements
          onWeightSaved={(w) => setWeight(String(w))}
          height={heightNum > 0 ? heightNum : null}
          sex={sex}
        />

        <div className="flex justify-center gap-4 pt-2 text-xs text-zinc-500 dark:text-zinc-400">
          <Link href="/terms" className="hover:text-foreground transition">{t("auth.terms")}</Link>
          <Link href="/privacy" className="hover:text-foreground transition">{t("auth.privacy")}</Link>
        </div>
      </div>
    </div>
  );
}

function Disclosure({
  open,
  onToggle,
  title,
  summary,
  children,
}: {
  open: boolean;
  onToggle: () => void;
  title: string;
  summary: string;
  children: React.ReactNode;
}) {
  return (
    <div className="rounded-lg border border-zinc-200 dark:border-zinc-800">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className="w-full flex items-center justify-between gap-3 px-3 py-2.5 text-left"
      >
        <span className="text-sm font-medium shrink-0">{title}</span>
        <span className="flex items-center gap-1.5 min-w-0 text-xs text-zinc-500 dark:text-zinc-400">
          <span className="truncate">{summary}</span>
          <ChevronDown
            size={16}
            strokeWidth={1.5}
            className={`shrink-0 transition-transform ${open ? "rotate-180" : ""}`}
          />
        </span>
      </button>
      {open && <div className="px-3 pb-3 space-y-3">{children}</div>}
    </div>
  );
}
