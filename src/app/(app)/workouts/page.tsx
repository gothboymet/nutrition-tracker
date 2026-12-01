"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Minus, Plus, Pencil, History } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { localDateString } from "@/lib/date";
import { useI18n } from "@/lib/i18n/client";
import {
  formatShortDate,
  formatTarget,
  formatWeight,
  loadProgram,
  nextDay,
  Program,
  readyToAddWeight,
  WorkoutExercise,
} from "@/lib/workouts";

type Draft = Record<string, string[]>; // exercise id -> reps typed per set

const draftKey = (dayId: string) => `nt:workout-draft:${dayId}`;

const readDraft = (dayId: string): Draft => {
  try {
    return JSON.parse(localStorage.getItem(draftKey(dayId)) || "{}");
  } catch {
    return {};
  }
};

export default function WorkoutsPage() {
  const router = useRouter();
  const { t, locale } = useI18n();
  const kg = t("unit.kg");
  const [userId, setUserId] = useState<string | null>(null);
  const [program, setProgram] = useState<Program | null>(null);
  const [dayId, setDayId] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft>({});
  const [weights, setWeights] = useState<Record<string, number>>({});
  const [openHistory, setOpenHistory] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const weightTimers = useRef<Record<string, ReturnType<typeof setTimeout>>>({});

  const load = async (keepDay = false): Promise<Program | null> => {
    let loaded: Program | null = null;
    const { data: userData } = await supabase.auth.getUser();
    if (!userData.user) {
      router.push("/login");
      return null;
    }
    setUserId(userData.user.id);

    try {
      const p = await loadProgram(userData.user.id);
      setProgram(p);
      loaded = p;
      const w: Record<string, number> = {};
      p.exercises.forEach((e) => (w[e.id] = e.weight));
      setWeights(w);

      const target =
        keepDay && dayId && p.days.some((d) => d.id === dayId)
          ? dayId
          : nextDay(p)?.id ?? null;
      setDayId(target);
      if (target) setDraft(readDraft(target));
    } catch (err) {
      console.error(err);
      setError(t("workouts.err.load"));
    }
    return loaded;
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const selectDay = (id: string) => {
    setDayId(id);
    setDraft(readDraft(id));
    setOpenHistory(null);
    setMessage(null);
  };

  const updateDraft = (exerciseId: string, setIndex: number, value: string) => {
    if (!dayId) return;
    setDraft((prev) => {
      const reps = [...(prev[exerciseId] || [])];
      reps[setIndex] = value.replace(/[^\d]/g, "").slice(0, 3);
      const next = { ...prev, [exerciseId]: reps };
      try {
        localStorage.setItem(draftKey(dayId), JSON.stringify(next));
      } catch {}
      return next;
    });
  };

  // The working weight is saved as soon as it's changed (after a short pause),
  // and stays until it's changed again.
  // Typed text while the weight field is being edited.
  const [weightText, setWeightText] = useState<Record<string, string>>({});

  const typedWeight = (exerciseId: string) => {
    const text = weightText[exerciseId];
    if (text === undefined) return undefined;
    const value = Number(text.replace(",", "."));
    return Number.isFinite(value) ? value : undefined;
  };

  const changeWeight = (exercise: WorkoutExercise, direction: 1 | -1) => {
    const current =
      typedWeight(exercise.id) ?? weights[exercise.id] ?? exercise.weight;
    setWeightText((prev) => {
      const next = { ...prev };
      delete next[exercise.id];
      return next;
    });
    setWeight(
      exercise,
      Math.round((current + direction * exercise.weight_step) * 100) / 100
    );
  };

  const commitTypedWeight = (exercise: WorkoutExercise) => {
    const text = weightText[exercise.id];
    setWeightText((prev) => {
      const next = { ...prev };
      delete next[exercise.id];
      return next;
    });
    if (text === undefined) return;
    const value = Number(text.replace(",", "."));
    if (Number.isFinite(value)) setWeight(exercise, Math.round(value * 100) / 100);
  };

  const setWeight = (exercise: WorkoutExercise, raw: number) => {
    const value = Math.min(1000, Math.max(0, raw));
    setWeights((prev) => ({ ...prev, [exercise.id]: value }));

    clearTimeout(weightTimers.current[exercise.id]);
    weightTimers.current[exercise.id] = setTimeout(async () => {
      const { error } = await supabase
        .from("workout_exercises")
        .update({ weight: value })
        .eq("id", exercise.id);
      if (error) {
        console.error(error);
        setError(t("workouts.err.weight"));
      }
    }, 600);
  };

  const finish = async () => {
    if (!program || !dayId || !userId || savingRef.current) return;

    const exercises = program.exercises.filter((e) => e.day_id === dayId);
    const rows = exercises.flatMap((e) =>
      (draft[e.id] || [])
        .map((r, i) => ({ reps: r, set_index: i }))
        .filter((s) => s.reps !== "" && s.reps !== undefined && s.reps !== null)
        .map((s) => ({
          exercise_id: e.id,
          set_index: s.set_index,
          reps: Number(s.reps),
          weight: typedWeight(e.id) ?? weights[e.id] ?? e.weight,
        }))
    );

    if (rows.length === 0) {
      setError(t("workouts.enterReps"));
      return;
    }

    const missing = exercises.filter(
      (e) => (draft[e.id] || []).filter((r) => r).length === 0
    );
    if (
      missing.length > 0 &&
      !confirm(
        t("workouts.missingConfirm", { n: missing.length })
      )
    ) {
      return;
    }

    savingRef.current = true;
    setSaving(true);
    setError(null);

    try {
      // Save any weight change that's still waiting.
      await Promise.all(
        exercises
          .filter((e) => weightTimers.current[e.id])
          .map((e) => {
            clearTimeout(weightTimers.current[e.id]);
            delete weightTimers.current[e.id];
            return supabase
              .from("workout_exercises")
              .update({ weight: weights[e.id] })
              .eq("id", e.id);
          })
      );

      const { data: session, error: sessionError } = await supabase
        .from("workout_sessions")
        .insert({ user_id: userId, day_id: dayId, date: localDateString() })
        .select()
        .single();

      if (sessionError || !session) throw sessionError;

      const { error: setsError } = await supabase
        .from("workout_sets")
        .insert(rows.map((r) => ({ ...r, user_id: userId, session_id: session.id })));

      if (setsError) {
        await supabase.from("workout_sessions").delete().eq("id", session.id);
        throw setsError;
      }

      try {
        localStorage.removeItem(draftKey(dayId));
      } catch {}

      const dayName = program.days.find((d) => d.id === dayId)?.name ?? "";
      const updated = await load();
      setMessage(
        t("workouts.saved", { day: dayName, next: updated ? nextDay(updated)?.name ?? "" : "" })
      );
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (err) {
      console.error(err);
      setError(t("workouts.err.save"));
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  if (!program) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-6 text-sm text-zinc-500">
        {error ? <p className="text-red-500">{error}</p> : t("common.loading")}
      </div>
    );
  }

  if (program.days.length === 0) {
    return (
      <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-4">
        <h1 className="text-xl font-semibold tracking-tight">{t("workouts.title")}</h1>
        <p className="text-sm text-zinc-500 dark:text-zinc-400">
          {t("workouts.setupText")}
        </p>
        <Link
          href="/workouts/edit"
          className="inline-block px-4 py-2 rounded-lg text-sm bg-foreground text-background hover:opacity-90 transition"
        >
          {t("workouts.createProgram")}
        </Link>
      </div>
    );
  }

  const next = nextDay(program);
  const day = program.days.find((d) => d.id === dayId) || next;
  const exercises = program.exercises.filter((e) => e.day_id === day?.id);
  const lastSession = program.sessions[0];
  const lastDay = lastSession
    ? program.days.find((d) => d.id === lastSession.day_id)
    : null;

  return (
    <div className="min-h-screen bg-background text-foreground">
      {error && (
        <div className="fixed bottom-[calc(5rem+env(safe-area-inset-bottom))] sm:bottom-4 left-1/2 -translate-x-1/2 z-50 max-w-sm w-[calc(100%-2rem)] flex items-start gap-3 text-sm text-red-600 bg-red-50 dark:bg-red-950 dark:text-red-300 border border-red-200 dark:border-red-900 rounded-lg px-3 py-2 shadow">
          <span className="flex-1">{error}</span>
          <button onClick={() => setError(null)} className="opacity-70 hover:opacity-100">
            ✕
          </button>
        </div>
      )}

      <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
        <div className="flex items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1.5">
            {program.days.map((d) => (
              <button
                key={d.id}
                onClick={() => selectDay(d.id)}
                className={`px-3 py-1.5 text-sm rounded-lg border transition ${
                  d.id === day?.id
                    ? "border-foreground font-medium"
                    : "border-zinc-200 dark:border-zinc-800 text-zinc-500 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                }`}
              >
                {d.name}
                {d.id === next?.id && (
                  <span className="ml-1.5 text-xs text-emerald-600 dark:text-emerald-400">
                    {t("workouts.next")}
                  </span>
                )}
              </button>
            ))}
          </div>
          <div className="flex-none flex">
          <Link
            href="/workouts/history"
            aria-label={t("workouts.history")}
            title={t("workouts.history")}
            className="p-2 rounded-lg text-zinc-500 dark:text-zinc-400 hover:text-foreground hover:bg-zinc-100 dark:hover:bg-zinc-800 transition"
          >
            <History size={16} strokeWidth={1.5} />
          </Link>
          <Link
            href="/workouts/edit"
            aria-label={t("workouts.editProgram")}
            title={t("workouts.editProgram")}
            className="flex-none p-2 rounded-lg text-zinc-500 dark:text-zinc-400 hover:text-foreground hover:bg-zinc-100 dark:hover:bg-zinc-800 transition"
          >
            <Pencil size={16} strokeWidth={1.5} />
          </Link>
          </div>
        </div>

        {message && (
          <div className="text-sm text-emerald-700 bg-emerald-50 dark:bg-emerald-950 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-900 rounded-lg px-3 py-2">
            {message}
          </div>
        )}

        <div>
          <h1 className="text-xl font-semibold tracking-tight">{day?.name}</h1>
          <p className="text-sm text-zinc-500 dark:text-zinc-400">
            {[
              day?.focus,
              lastDay &&
                t("workouts.lastWorkout", {
                  day: lastDay.name,
                  date: formatShortDate(lastSession.date),
                }),
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
        </div>

        {exercises.length === 0 && (
          <p className="text-sm text-zinc-500">
            {t("workouts.noExercises")}{" "}
            <Link href="/workouts/edit" className="underline">
              {t("workouts.addExercises")}
            </Link>
          </p>
        )}

        <div className="space-y-3">
          {exercises.map((exercise) => {
            const history = program.history[exercise.id];
            const last = history?.[0];
            const reps = draft[exercise.id] || [];
            const weight = weights[exercise.id] ?? exercise.weight;
            const addWeight = readyToAddWeight({ ...exercise, weight }, history);

            return (
              <div
                key={exercise.id}
                className="border border-zinc-200 dark:border-zinc-800 rounded-xl p-4 space-y-3"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-sm font-semibold">{exercise.name}</div>
                    <div className="text-xs text-zinc-500 dark:text-zinc-400">
                      {formatTarget(exercise, (n) => t("workouts.sets", { sets: n }))}
                      {last &&
                        ` · ${t("workouts.last", { reps: last.reps.join(" · ") })}${
                          last.weight !== weight
                            ? ` ${t("workouts.at", { weight: formatWeight(last.weight, kg, locale) })}`
                            : ""
                        }`}
                    </div>
                  </div>

                    <div className="flex-none flex items-center gap-1">
                      <button
                        onClick={() => changeWeight(exercise, -1)}
                        aria-label={t("workouts.lessWeight")}
                        className="p-1.5 rounded-md border border-zinc-300 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition"
                      >
                        <Minus size={14} strokeWidth={1.75} />
                      </button>
                      <label className="flex items-center gap-1 text-sm font-medium">
                        <input
                          inputMode="decimal"
                          aria-label={t("workouts.weightOf", { name: exercise.name })}
                          value={weightText[exercise.id] ?? String(weight)}
                          onFocus={(e) => e.target.select()}
                          onChange={(e) =>
                            setWeightText((prev) => ({
                              ...prev,
                              [exercise.id]: e.target.value.replace(/[^\d.,]/g, "").slice(0, 6),
                            }))
                          }
                          onBlur={() => commitTypedWeight(exercise)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") (e.target as HTMLInputElement).blur();
                          }}
                          className="w-14 h-8 text-center tabular-nums bg-background border border-zinc-300 dark:border-zinc-700 rounded-md text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-foreground/20"
                        />
                        {kg}
                      </label>
                      <button
                        onClick={() => changeWeight(exercise, 1)}
                        aria-label={t("workouts.moreWeight")}
                        className="p-1.5 rounded-md border border-zinc-300 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition"
                      >
                        <Plus size={14} strokeWidth={1.75} />
                      </button>
                    </div>
                </div>

                {addWeight && (
                  <div className="text-xs text-emerald-700 bg-emerald-50 dark:bg-emerald-950 dark:text-emerald-300 rounded-lg px-2.5 py-1.5">
                    {t("workouts.addWeightHint", { reps: exercise.reps_max ?? "" })}
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2">
                  {Array.from({ length: exercise.sets_max }).map((_, i) => (
                    <input
                      key={i}
                      inputMode="numeric"
                      aria-label={t("workouts.setReps", { n: i + 1 })}
                      placeholder={
                        last?.reps[i] !== undefined
                          ? String(last.reps[i])
                          : i >= exercise.sets_min
                          ? "—"
                          : ""
                      }
                      value={reps[i] ?? ""}
                      onChange={(e) => updateDraft(exercise.id, i, e.target.value)}
                      className="w-14 h-9 text-center bg-background border border-zinc-300 dark:border-zinc-700 rounded-lg text-base sm:text-sm placeholder:text-zinc-300 dark:placeholder:text-zinc-600 focus:outline-none focus:ring-2 focus:ring-foreground/20"
                    />
                  ))}
                  <span className="text-xs text-zinc-400">
                    {t("workouts.reps")}
                    {exercise.sets_max > exercise.sets_min && ` · ${t("workouts.lastOptional")}`}
                  </span>
                  {history && history.length > 0 && (
                    <button
                      onClick={() =>
                        setOpenHistory(openHistory === exercise.id ? null : exercise.id)
                      }
                      aria-label={t("workouts.exerciseHistory")}
                      title={t("workouts.exerciseHistory")}
                      className="ml-auto p-1.5 rounded-md text-zinc-400 hover:text-foreground hover:bg-zinc-100 dark:hover:bg-zinc-800 transition"
                    >
                      <History size={15} strokeWidth={1.5} />
                    </button>
                  )}
                </div>

                {openHistory === exercise.id && history && (
                  <div className="max-h-60 overflow-y-auto text-xs text-zinc-500 dark:text-zinc-400 space-y-1 border-t border-zinc-200 dark:border-zinc-800 pt-2">
                    {history.map((h, i) => (
                      <div key={i} className="flex justify-between gap-3">
                        <span>{formatShortDate(h.date)}</span>
                        <span className="tabular-nums">
                          {`${formatWeight(h.weight, kg, locale)} · `}
                          {h.reps.join(" · ")}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {exercises.length > 0 && (
          <button
            onClick={finish}
            disabled={saving}
            className="w-full py-2.5 rounded-lg text-sm bg-foreground text-background hover:opacity-90 transition disabled:opacity-50 disabled:cursor-wait"
          >
            {saving ? t("common.saving") : t("workouts.finish", { day: day?.name ?? "" })}
          </button>
        )}
        {exercises.length > 0 &&
          Object.values(draft).some((reps) => reps.some((r) => r)) && (
            <p className="text-xs text-center text-zinc-500 dark:text-zinc-400 -mt-2">
              {t("workouts.draftHint")}
            </p>
          )}
      </div>
    </div>
  );
}
