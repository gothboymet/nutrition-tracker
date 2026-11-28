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

export type WorkoutExercise = {
  id: string;
  day_id: string;
  name: string;
  sets_min: number;
  sets_max: number;
  reps_min: number | null;
  reps_max: number | null;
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

// About a year of training at 3 workouts a week.
const HISTORY_SESSIONS = 160;
// Supabase returns at most 1000 rows per request; ~25 sets per workout.
const SESSIONS_PER_REQUEST = 30;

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
    const chunks: string[][] = [];
    for (let i = 0; i < sessionList.length; i += SESSIONS_PER_REQUEST) {
      chunks.push(sessionList.slice(i, i + SESSIONS_PER_REQUEST).map((s) => s.id));
    }
    const results = await Promise.all(
      chunks.map((ids) =>
        supabase
          .from("workout_sets")
          .select("session_id, exercise_id, set_index, reps, weight")
          .in("session_id", ids)
          .order("set_index", { ascending: true })
      )
    );
    const failed = results.find((r) => r.error);
    if (failed) throw failed.error;
    const sets = results.flatMap((r) => r.data || []);

    // Sessions are newest first, so history comes out newest first too.
    const bySession: Record<string, WorkoutSet[]> = {};
    sets.forEach((s) => (bySession[s.session_id] ||= []).push(s));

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
  if (!last || !exercise.reps_max) return false;
  return (
    last.weight === exercise.weight &&
    last.reps.length >= exercise.sets_min &&
    last.reps.every((r) => r >= (exercise.reps_max as number))
  );
}

export const formatWeight = (weight: number, unit = "kg", locale?: string) =>
  `${weight.toLocaleString(locale, { maximumFractionDigits: 2 })} ${unit}`;

/** "3 × 8–12", or "2–3 sets" (setsLabel turns the count into words). */
export const formatTarget = (
  exercise: WorkoutExercise,
  setsLabel: (sets: string) => string = (n) => `${n} sets`
) => {
  const sets =
    exercise.sets_min === exercise.sets_max
      ? `${exercise.sets_min}`
      : `${exercise.sets_min}–${exercise.sets_max}`;
  if (!exercise.reps_min && !exercise.reps_max) return setsLabel(sets);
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
