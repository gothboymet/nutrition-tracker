"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "@/lib/supabase";
import { useRouter } from "next/navigation";
import { Calculator, ChevronDown, Copy } from "lucide-react";
import {
  calculateTargets,
  estimateCalories,
  Mode,
  MODES,
  Sex,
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

  const [weight, setWeight] = useState("");
  const [height, setHeight] = useState("");
  const [calories, setCalories] = useState("");
  const [mode, setMode] = useState<Mode>("cut");
  const [sex, setSex] = useState<Sex | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  // Calorie calculator — these values are never saved.
  const [calcOpen, setCalcOpen] = useState(false);
  const [age, setAge] = useState("");
  const [stepsFactor, setStepsFactor] = useState(1.4);
  const [strengthMin, setStrengthMin] = useState("");
  const [otherMin, setOtherMin] = useState("");
  const [flash, setFlash] = useState(false);
  const caloriesRef = useRef<HTMLInputElement>(null);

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
        setWeight(String(data.weight));
        setHeight(data.height ? String(data.height) : "");
        setCalories(String(data.calorie_target));
        if (MODES.includes(data.mode)) setMode(data.mode);
        if (data.sex === "male" || data.sex === "female") setSex(data.sex);
      }

      setLoading(false);
    };

    loadProfile();
  }, [router]);

  const weightNum = num(weight);
  const heightNum = num(height);
  const caloriesNum = num(calories);

  const preview = useMemo(
    () =>
      weightNum > 0 && caloriesNum > 0
        ? calculateTargets({
            weight: weightNum,
            height: heightNum > 0 ? heightNum : null,
            calories: caloriesNum,
            mode,
          })
        : null,
    [weightNum, heightNum, caloriesNum, mode]
  );

  const estimate = sex && estimateCalories({
    sex,
    age: num(age),
    height: heightNum,
    weight: weightNum,
    stepsFactor,
    strengthMinutesPerWeek: num(strengthMin) || 0,
    otherMinutesPerWeek: num(otherMin) || 0,
    mode,
  });

  const applyEstimate = () => {
    if (!estimate) return;
    setCalories(String(estimate));
    setCalcOpen(false);
    setMessage(t("profile.calc.applied"));
    setFlash(true);
    setTimeout(() => setFlash(false), 1500);
    caloriesRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  };

  const copyPrompt = async () => {
    try {
      await navigator.clipboard.writeText(t("profile.ai.prompt"));
      setMessage(t("profile.ai.copied"));
    } catch {
      window.prompt(t("profile.ai.copyManually"), t("profile.ai.prompt"));
    }
  };

  const handleSave = async () => {
    if (!(weightNum > 0) || !(caloriesNum > 0)) {
      alert(t("profile.positive"));
      return;
    }
    if (!sex) {
      alert(t("profile.sexRequired"));
      return;
    }
    if (!(heightNum >= 100 && heightNum <= 250)) {
      alert(t("profile.heightInvalid"));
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
      weight: weightNum,
      height: heightNum,
      sex,
      calorie_target: Math.round(caloriesNum),
      mode,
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

    // New targets for today and future days. Past days keep the targets
    // they were eaten against.
    const newTargets = calculateTargets({
      weight: weightNum,
      height: heightNum,
      calories: caloriesNum,
      mode,
    });

    const { error: daysError } = await supabase
      .from("days")
      .update(newTargets)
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

  return (
    <div className="min-h-screen bg-background text-foreground">
      <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-8">
        <div className="border border-zinc-200 dark:border-zinc-800 rounded-xl p-6 bg-white dark:bg-neutral-950 space-y-5">
          <h1 className="text-xl font-semibold tracking-tight">{t("profile.title")}</h1>

          <div className="space-y-1.5">
            <label className={labelClass}>{t("profile.calc.sex")}</label>
            <div className="flex rounded-lg border border-zinc-300 dark:border-zinc-700 overflow-hidden divide-x divide-zinc-300 dark:divide-zinc-700">
              {(["male", "female"] as const).map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setSex(s)}
                  className={`flex-1 py-2 text-sm transition ${
                    sex === s
                      ? "bg-zinc-200 dark:bg-neutral-800 text-black dark:text-white font-medium"
                      : "bg-transparent text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-neutral-900"
                  }`}
                >
                  {t(s === "male" ? "profile.sex.male" : "profile.sex.female")}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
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

          <div className="space-y-1.5">
            <label className={labelClass}>{t("profile.mode")}</label>
            <div className="flex rounded-lg border border-zinc-300 dark:border-zinc-700 overflow-hidden divide-x divide-zinc-300 dark:divide-zinc-700">
              {MODES.map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setMode(m)}
                  className={`flex-1 min-w-0 px-1 py-2 text-sm truncate transition ${
                    mode === m
                      ? "bg-zinc-200 dark:bg-neutral-800 text-black dark:text-white font-medium"
                      : "bg-transparent text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-neutral-900"
                  }`}
                >
                  {t(`profile.mode.${m}` as TKey)}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <label className={labelClass}>{t("profile.calorieTarget")}</label>
            <input
              ref={caloriesRef}
              inputMode="numeric"
              value={calories}
              onChange={(e) => setCalories(e.target.value)}
              className={`${inputClass} ${flash ? "ring-2 ring-emerald-500" : ""}`}
            />

            <button
              type="button"
              onClick={() => setCalcOpen((v) => !v)}
              aria-expanded={calcOpen}
              className="w-full mt-2 flex items-center justify-center gap-1.5 py-2 rounded-lg text-sm border border-zinc-300 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-neutral-900 transition"
            >
              <Calculator size={16} strokeWidth={1.5} />
              {t("profile.calc.open")}
              <ChevronDown
                size={16}
                strokeWidth={1.5}
                className={`transition-transform ${calcOpen ? "rotate-180" : ""}`}
              />
            </button>

            <div
              className={`grid transition-[grid-template-rows] duration-300 ${
                calcOpen ? "grid-rows-[1fr]" : "grid-rows-[0fr]"
              }`}
            >
              <div className="overflow-hidden" inert={!calcOpen}>
                <div className="mt-2 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-neutral-900/50 p-4 space-y-4">
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <label className={labelClass}>{t("profile.calc.age")}</label>
                      <input
                        inputMode="numeric"
                        value={age}
                        onChange={(e) => setAge(e.target.value)}
                        className={inputClass}
                      />
                    </div>
                  </div>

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
                  <p className="text-xs text-zinc-400 -mt-2">{t("profile.calc.otherHint")}</p>

                  {!estimate && (
                    <p className="text-xs text-zinc-500">{t("profile.calc.needData")}</p>
                  )}

                  <button
                    type="button"
                    onClick={applyEstimate}
                    disabled={!estimate}
                    className="w-full py-2.5 rounded-lg text-sm font-medium bg-foreground text-background hover:opacity-90 transition disabled:opacity-40"
                  >
                    {estimate
                      ? t("profile.calc.apply", { kcal: fmt(estimate) })
                      : t("profile.calc.applyEmpty")}
                  </button>

                  <p className="text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed">
                    {t("profile.calc.note")}{" "}
                    <button
                      type="button"
                      onClick={copyPrompt}
                      className="inline-flex items-center gap-1 underline underline-offset-2 hover:text-foreground"
                    >
                      <Copy size={12} strokeWidth={1.75} />
                      {t("profile.ai.link")}
                    </button>
                  </p>
                </div>
              </div>
            </div>
          </div>

          {preview && (
            <div className="rounded-lg bg-zinc-50 dark:bg-neutral-900/50 px-3 py-2.5 text-sm">
              <div className={labelClass}>{t("profile.preview")}</div>
              <div className="mt-0.5 font-medium tabular-nums">
                {t("nutrient.protein")} {fmt(preview.protein_target)} {t("unit.g")} ·{" "}
                {t("nutrient.fat")} {fmt(preview.fat_target)} {t("unit.g")} ·{" "}
                {t("nutrient.carbs")} {fmt(preview.carb_target)} {t("unit.g")}
              </div>
            </div>
          )}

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
      </div>
    </div>
  );
}
