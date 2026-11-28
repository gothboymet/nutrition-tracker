import { supabase } from "@/lib/supabase";

// Workout program: days go in a circle (A -> B -> C -> A ...), not by calendar.
// Each exercise belongs to one day and keeps its own working weight, so the
// same lift can be heavy on a strength day and lighter on a volume day.

export type WorkoutDay = {
  id: string;
  name: string;
  focus: string | null;
  order_index: number;
};

/**
 * How the weight of an exercise is counted. Chosen by the user per exercise:
 * - "load":  weight of the dumbbells/bar, shown as "22.5 kg"
 * - "added": extra weight on top of bodyweight (pull-ups, dips), shown as "+5 kg"
 * - "none":  bodyweight only, reps are logged without a weight
 */
export type WeightMode = "load" | "added" | "none";

export const WEIGHT_MODES: { value: WeightMode; label: string }[] = [
  { value: "load", label: "Weight (dumbbells, bar)" },
  { value: "added", label: "Added to bodyweight (+kg)" },
  { value: "none", label: "No weight" },
];

export const usesWeight = (e: { weight_mode: WeightMode }) => e.weight_mode !== "none";

export type WorkoutExercise = {
  id: string;
  day_id: string;
  name: string;
  sets_min: number;
  sets_max: number;
  reps_min: number | null;
  reps_max: number | null;
  weight_mode: WeightMode;
  weight: number;
  weight_step: number;
  order_index: number;
};

export type WorkoutSession = {
  id: string;
  day_id: string;
  date: string;
  created_at: string;
};

export type WorkoutSet = {
  session_id: string;
  exercise_id: string;
  set_index: number;
  reps: number;
  weight: number;
};

/** One past performance of an exercise. */
export type ExerciseLog = {
  date: string;
  weight: number;
  reps: number[];
};

export type Program = {
  days: WorkoutDay[];
  exercises: WorkoutExercise[];
  sessions: WorkoutSession[];
  /** Past performances per exercise, newest first. */
  history: Record<string, ExerciseLog[]>;
};

const HISTORY_SESSIONS = 60;

export async function loadProgram(userId: string): Promise<Program> {
  const [{ data: days, error: daysError }, { data: exercises, error: exError }] =
    await Promise.all([
      supabase
        .from("workout_days")
        .select("id, name, focus, order_index")
        .eq("user_id", userId)
        .eq("archived", false)
        .order("order_index", { ascending: true }),
      supabase
        .from("workout_exercises")
        .select("*")
        .eq("user_id", userId)
        .eq("archived", false)
        .order("order_index", { ascending: true }),
    ]);

  if (daysError) throw daysError;
  if (exError) throw exError;

  const { data: sessions, error: sessionsError } = await supabase
    .from("workout_sessions")
    .select("id, day_id, date, created_at")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(HISTORY_SESSIONS);

  if (sessionsError) throw sessionsError;

  const history: Program["history"] = {};
  const sessionList: WorkoutSession[] = sessions || [];

  if (sessionList.length) {
    const { data: sets, error: setsError } = await supabase
      .from("workout_sets")
      .select("session_id, exercise_id, set_index, reps, weight")
      .in("session_id", sessionList.map((s) => s.id))
      .order("set_index", { ascending: true });

    if (setsError) throw setsError;

    // Sessions are newest first, so history comes out newest first too.
    const bySession: Record<string, WorkoutSet[]> = {};
    (sets || []).forEach((s) => (bySession[s.session_id] ||= []).push(s));

    sessionList.forEach((session) => {
      const perExercise: Record<string, WorkoutSet[]> = {};
      (bySession[session.id] || []).forEach((s) =>
        (perExercise[s.exercise_id] ||= []).push(s)
      );
      Object.entries(perExercise).forEach(([exerciseId, list]) => {
        (history[exerciseId] ||= []).push({
          date: session.date,
          weight: Number(list[0].weight),
          reps: list.map((s) => s.reps),
        });
      });
    });
  }

  return {
    days: days || [],
    exercises: (exercises || []).map((e) => ({
      ...e,
      weight: Number(e.weight),
      weight_step: Number(e.weight_step),
    })),
    sessions: sessionList,
    history,
  };
}

/** The day after the last finished workout, going round in a circle. */
export function nextDay(program: Program): WorkoutDay | null {
  if (program.days.length === 0) return null;
  const last = program.sessions[0];
  const lastIndex = last
    ? program.days.findIndex((d) => d.id === last.day_id)
    : -1;
  return program.days[(lastIndex + 1) % program.days.length];
}

/** Last time all sets reached the top of the rep range at today's weight. */
export function readyToAddWeight(
  exercise: WorkoutExercise,
  history: ExerciseLog[] | undefined
): boolean {
  const last = history?.[0];
  if (!last || !usesWeight(exercise) || !exercise.reps_max) return false;
  return (
    last.weight === exercise.weight &&
    last.reps.length >= exercise.sets_min &&
    last.reps.every((r) => r >= (exercise.reps_max as number))
  );
}

export const formatWeight = (exercise: WorkoutExercise, weight: number) => {
  const value = Number.isInteger(weight) ? String(weight) : weight.toFixed(1);
  return exercise.weight_mode === "added" ? `+${value} kg` : `${value} kg`;
};

export const formatTarget = (exercise: WorkoutExercise) => {
  const sets =
    exercise.sets_min === exercise.sets_max
      ? `${exercise.sets_min}`
      : `${exercise.sets_min}–${exercise.sets_max}`;
  if (!exercise.reps_min && !exercise.reps_max) return `${sets} sets`;
  const reps =
    exercise.reps_min && exercise.reps_max && exercise.reps_min !== exercise.reps_max
      ? `${exercise.reps_min}–${exercise.reps_max}`
      : `${exercise.reps_max ?? exercise.reps_min}`;
  return `${sets} × ${reps}`;
};

export const formatShortDate = (date: string) => {
  const [y, m, d] = date.split("-");
  return `${d}.${m}.${y}`;
};
