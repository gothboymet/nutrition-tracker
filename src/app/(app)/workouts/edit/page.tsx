"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowDown, ArrowUp, ChevronLeft, Plus, Trash2 } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { loadProgram, WEIGHT_MODES, WeightMode } from "@/lib/workouts";

// Editing works on a local copy; nothing is written until "Save program".
// Removed days/exercises are archived, not deleted, so history is kept.

type DayForm = { id: string; name: string; focus: string; isNew?: boolean };

type ExerciseForm = {
  id: string;
  day_id: string;
  name: string;
  sets_min: string;
  sets_max: string;
  reps_min: string;
  reps_max: string;
  weight_mode: WeightMode;
  weight_step: string;
  isNew?: boolean;
};

const uuid = () => crypto.randomUUID();

const inputClass =
  "bg-background border border-zinc-300 dark:border-zinc-700 rounded-lg px-2 py-1.5 text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-foreground/20";

const intOrNull = (v: string) => {
  const n = parseInt(v, 10);
  return Number.isFinite(n) && n > 0 ? n : null;
};

export default function EditProgramPage() {
  const router = useRouter();
  const [userId, setUserId] = useState<string | null>(null);
  const [days, setDays] = useState<DayForm[]>([]);
  const [exercises, setExercises] = useState<ExerciseForm[]>([]);
  const [removedDays, setRemovedDays] = useState<string[]>([]);
  const [removedExercises, setRemovedExercises] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const savingRef = useRef(false);

  useEffect(() => {
    const init = async () => {
      const { data: userData } = await supabase.auth.getUser();
      if (!userData.user) {
        router.push("/login");
        return;
      }
      setUserId(userData.user.id);
      try {
        const p = await loadProgram(userData.user.id);
        setDays(p.days.map((d) => ({ id: d.id, name: d.name, focus: d.focus || "" })));
        setExercises(
          p.exercises.map((e) => ({
            id: e.id,
            day_id: e.day_id,
            name: e.name,
            sets_min: String(e.sets_min),
            sets_max: String(e.sets_max),
            reps_min: e.reps_min ? String(e.reps_min) : "",
            reps_max: e.reps_max ? String(e.reps_max) : "",
            weight_mode: e.weight_mode,
            weight_step: String(e.weight_step),
          }))
        );
      } catch (err) {
        console.error(err);
        setError("Could not load the program.");
      }
      setLoading(false);
    };
    init();
  }, [router]);

  const move = <T,>(list: T[], index: number, dir: -1 | 1) => {
    const j = index + dir;
    if (j < 0 || j >= list.length) return list;
    const copy = [...list];
    [copy[index], copy[j]] = [copy[j], copy[index]];
    return copy;
  };

  const addDay = () => {
    const letter = String.fromCharCode(65 + days.length);
    setDays([...days, { id: uuid(), name: `Day ${letter}`, focus: "", isNew: true }]);
  };

  const removeDay = (day: DayForm) => {
    if (!confirm(`Remove ${day.name || "this day"} and its exercises? History is kept.`)) return;
    setDays(days.filter((d) => d.id !== day.id));
    const dayExercises = exercises.filter((e) => e.day_id === day.id);
    setExercises(exercises.filter((e) => e.day_id !== day.id));
    if (!day.isNew) setRemovedDays([...removedDays, day.id]);
    setRemovedExercises([
      ...removedExercises,
      ...dayExercises.filter((e) => !e.isNew).map((e) => e.id),
    ]);
  };

  const addExercise = (dayId: string) =>
    setExercises([
      ...exercises,
      {
        id: uuid(),
        day_id: dayId,
        name: "",
        sets_min: "3",
        sets_max: "3",
        reps_min: "8",
        reps_max: "12",
        weight_mode: "load",
        weight_step: "2.5",
        isNew: true,
      },
    ]);

  const updateExercise = (id: string, patch: Partial<ExerciseForm>) =>
    setExercises(exercises.map((e) => (e.id === id ? { ...e, ...patch } : e)));

  const moveExercise = (exercise: ExerciseForm, dir: -1 | 1) => {
    const dayList = exercises.filter((e) => e.day_id === exercise.day_id);
    const moved = move(dayList, dayList.indexOf(exercise), dir);
    setExercises([...exercises.filter((e) => e.day_id !== exercise.day_id), ...moved]);
  };

  const removeExercise = (exercise: ExerciseForm) => {
    setExercises(exercises.filter((e) => e.id !== exercise.id));
    if (!exercise.isNew) setRemovedExercises([...removedExercises, exercise.id]);
  };

  const save = async () => {
    if (!userId || savingRef.current) return;

    if (days.some((d) => !d.name.trim())) {
      setError("Every day needs a name.");
      return;
    }
    if (exercises.some((e) => !e.name.trim())) {
      setError("Every exercise needs a name.");
      return;
    }

    savingRef.current = true;
    setSaving(true);
    setError(null);

    try {
      if (days.length) {
        const { error } = await supabase.from("workout_days").upsert(
          days.map((d, i) => ({
            id: d.id,
            user_id: userId,
            name: d.name.trim(),
            focus: d.focus.trim() || null,
            order_index: i,
          }))
        );
        if (error) throw error;
      }

      if (exercises.length) {
        const rows = days.flatMap((d) =>
          exercises
            .filter((e) => e.day_id === d.id)
            .map((e, i) => {
              const setsMin = Math.min(10, intOrNull(e.sets_min) ?? 1);
              const setsMax = Math.min(10, Math.max(setsMin, intOrNull(e.sets_max) ?? setsMin));
              const repsMin = intOrNull(e.reps_min);
              const repsMax = intOrNull(e.reps_max) ?? repsMin;
              const step = Number(e.weight_step.replace(",", "."));
              return {
                id: e.id,
                user_id: userId,
                day_id: d.id,
                name: e.name.trim(),
                sets_min: setsMin,
                sets_max: setsMax,
                reps_min: repsMin && repsMax ? Math.min(repsMin, repsMax) : repsMin,
                reps_max: repsMin && repsMax ? Math.max(repsMin, repsMax) : repsMax,
                weight_mode: e.weight_mode,
                weight_step: step > 0 ? step : 2.5,
                order_index: i,
              };
            })
        );
        const { error } = await supabase.from("workout_exercises").upsert(rows);
        if (error) throw error;
      }

      if (removedExercises.length) {
        const { error } = await supabase
          .from("workout_exercises")
          .update({ archived: true })
          .in("id", removedExercises);
        if (error) throw error;
      }

      if (removedDays.length) {
        const { error } = await supabase
          .from("workout_days")
          .update({ archived: true })
          .in("id", removedDays);
        if (error) throw error;
      }

      router.push("/workouts");
    } catch (err) {
      console.error(err);
      setError("Could not save the program. Check your connection and try again.");
      savingRef.current = false;
      setSaving(false);
    }
  };

  if (loading) {
    return <div className="max-w-3xl mx-auto px-4 py-6 text-sm text-zinc-500">Loading...</div>;
  }

  return (
    <div className="min-h-screen bg-background text-foreground">
      <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6 pb-24">
        <div className="flex items-center gap-2">
          <Link
            href="/workouts"
            aria-label="Back to workouts"
            className="p-1.5 rounded-md text-zinc-500 hover:text-foreground hover:bg-zinc-100 dark:hover:bg-zinc-800 transition"
          >
            <ChevronLeft size={18} strokeWidth={1.5} />
          </Link>
          <h1 className="text-xl font-semibold tracking-tight">Edit program</h1>
        </div>
        <p className="text-sm text-zinc-500 dark:text-zinc-400">
          Days go in a circle in this order. Weights are set on the workout screen.
        </p>

        {days.map((day, dayIndex) => (
          <div
            key={day.id}
            className="border border-zinc-200 dark:border-zinc-800 rounded-xl p-4 space-y-3"
          >
            <div className="flex gap-2 items-center">
              <input
                value={day.name}
                placeholder="Day name"
                onChange={(e) =>
                  setDays(days.map((d) => (d.id === day.id ? { ...d, name: e.target.value } : d)))
                }
                className={`${inputClass} w-28 font-medium`}
              />
              <input
                value={day.focus}
                placeholder="Focus, e.g. volume"
                onChange={(e) =>
                  setDays(days.map((d) => (d.id === day.id ? { ...d, focus: e.target.value } : d)))
                }
                className={`${inputClass} flex-1 min-w-0`}
              />
              <div className="flex-none flex">
                <IconButton label="Move day up" onClick={() => setDays(move(days, dayIndex, -1))}>
                  <ArrowUp size={15} strokeWidth={1.5} />
                </IconButton>
                <IconButton label="Move day down" onClick={() => setDays(move(days, dayIndex, 1))}>
                  <ArrowDown size={15} strokeWidth={1.5} />
                </IconButton>
                <IconButton label="Remove day" onClick={() => removeDay(day)} danger>
                  <Trash2 size={15} strokeWidth={1.5} />
                </IconButton>
              </div>
            </div>

            {exercises
              .filter((e) => e.day_id === day.id)
              .map((ex) => (
                <div
                  key={ex.id}
                  className="border-t border-zinc-200 dark:border-zinc-800 pt-3 space-y-2"
                >
                  <div className="flex gap-2 items-center">
                    <input
                      value={ex.name}
                      placeholder="Exercise name"
                      onChange={(e) => updateExercise(ex.id, { name: e.target.value })}
                      className={`${inputClass} flex-1 min-w-0`}
                    />
                    <div className="flex-none flex">
                      <IconButton label="Move exercise up" onClick={() => moveExercise(ex, -1)}>
                        <ArrowUp size={15} strokeWidth={1.5} />
                      </IconButton>
                      <IconButton label="Move exercise down" onClick={() => moveExercise(ex, 1)}>
                        <ArrowDown size={15} strokeWidth={1.5} />
                      </IconButton>
                      <IconButton label="Remove exercise" onClick={() => removeExercise(ex)} danger>
                        <Trash2 size={15} strokeWidth={1.5} />
                      </IconButton>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-zinc-500 dark:text-zinc-400">
                    <RangeField
                      label="Sets"
                      min={ex.sets_min}
                      max={ex.sets_max}
                      onChange={(min, max) => updateExercise(ex.id, { sets_min: min, sets_max: max })}
                    />
                    <RangeField
                      label="Reps"
                      min={ex.reps_min}
                      max={ex.reps_max}
                      onChange={(min, max) => updateExercise(ex.id, { reps_min: min, reps_max: max })}
                    />
                    <select
                      value={ex.weight_mode}
                      onChange={(e) =>
                        updateExercise(ex.id, { weight_mode: e.target.value as WeightMode })
                      }
                      aria-label="Weight type"
                      className={`${inputClass} py-1.5`}
                    >
                      {WEIGHT_MODES.map((m) => (
                        <option key={m.value} value={m.value}>
                          {m.label}
                        </option>
                      ))}
                    </select>
                    {ex.weight_mode !== "none" && (
                      <label className="flex items-center gap-1.5">
                        Step
                        <input
                          inputMode="decimal"
                          value={ex.weight_step}
                          onChange={(e) => updateExercise(ex.id, { weight_step: e.target.value })}
                          className={`${inputClass} w-14 text-center`}
                        />
                        kg
                      </label>
                    )}
                  </div>
                </div>
              ))}

            <button
              onClick={() => addExercise(day.id)}
              className="inline-flex items-center gap-1 text-sm text-zinc-500 dark:text-zinc-400 hover:text-foreground transition"
            >
              <Plus size={14} strokeWidth={1.75} /> Add exercise
            </button>
          </div>
        ))}

        <button
          onClick={addDay}
          className="w-full py-2 rounded-lg text-sm border border-dashed border-zinc-300 dark:border-zinc-700 text-zinc-500 hover:text-foreground hover:bg-zinc-50 dark:hover:bg-zinc-900 transition"
        >
          Add day
        </button>

        {error && <p className="text-sm text-red-500">{error}</p>}

        <div className="fixed bottom-0 inset-x-0 bg-background/90 backdrop-blur border-t border-zinc-200 dark:border-zinc-800">
          <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-3">
            <button
              onClick={save}
              disabled={saving}
              className="w-full py-2.5 rounded-lg text-sm bg-foreground text-background hover:opacity-90 transition disabled:opacity-50 disabled:cursor-wait"
            >
              {saving ? "Saving..." : "Save program"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function IconButton({
  label,
  onClick,
  danger,
  children,
}: {
  label: string;
  onClick: () => void;
  danger?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      aria-label={label}
      title={label}
      className={`p-1.5 rounded-md text-zinc-400 dark:text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition ${
        danger ? "hover:text-red-500" : "hover:text-foreground"
      }`}
    >
      {children}
    </button>
  );
}

function RangeField({
  label,
  min,
  max,
  onChange,
}: {
  label: string;
  min: string;
  max: string;
  onChange: (min: string, max: string) => void;
}) {
  const cls =
    "w-11 text-center bg-background border border-zinc-300 dark:border-zinc-700 rounded-lg px-1 py-1.5 text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-foreground/20";
  return (
    <span className="flex items-center gap-1">
      {label}
      <input
        inputMode="numeric"
        value={min}
        onChange={(e) => onChange(e.target.value.replace(/\D/g, ""), max)}
        className={cls}
      />
      –
      <input
        inputMode="numeric"
        value={max}
        onChange={(e) => onChange(min, e.target.value.replace(/\D/g, ""))}
        className={cls}
      />
    </span>
  );
}
