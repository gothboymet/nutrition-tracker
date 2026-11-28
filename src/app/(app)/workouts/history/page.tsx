"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronLeft, Trash2 } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { formatShortDate, formatWeight } from "@/lib/workouts";
import { useI18n } from "@/lib/i18n/client";

// Every finished workout, newest first, loaded 20 at a time.

const PAGE = 20;

type Entry = {
  id: string;
  date: string;
  dayName: string;
  exercises: { name: string; weight: number; reps: number[] }[];
};

export default function WorkoutHistoryPage() {
  const router = useRouter();
  const { t, locale } = useI18n();
  const [userId, setUserId] = useState<string | null>(null);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [hasMore, setHasMore] = useState(true);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const loadingRef = useRef(false);
  const loadedRef = useRef(0); // sessions fetched so far (deletes don't shift paging)

  const loadPage = async (uid: string, offset: number) => {
    if (loadingRef.current) return;
    loadingRef.current = true;
    setLoading(true);
    setError(null);

    try {
      const { data: sessions, error: sError } = await supabase
        .from("workout_sessions")
        .select("id, day_id, date")
        .eq("user_id", uid)
        .order("date", { ascending: false })
        .order("created_at", { ascending: false })
        .range(offset, offset + PAGE - 1);
      if (sError) throw sError;

      const list = sessions || [];
      loadedRef.current = offset + list.length;
      setHasMore(list.length === PAGE);
      if (list.length === 0) return;

      const { data: sets, error: setsError } = await supabase
        .from("workout_sets")
        .select("session_id, exercise_id, set_index, reps, weight")
        .in("session_id", list.map((s) => s.id))
        .order("set_index", { ascending: true });
      if (setsError) throw setsError;

      // Names include removed (archived) days and exercises, so old
      // workouts still read correctly after the program changes.
      const exerciseIds = [...new Set((sets || []).map((s) => s.exercise_id))];
      const dayIds = [...new Set(list.map((s) => s.day_id))];
      const [{ data: exercises }, { data: days }] = await Promise.all([
        exerciseIds.length
          ? supabase
              .from("workout_exercises")
              .select("id, name, order_index")
              .in("id", exerciseIds)
          : Promise.resolve({ data: [] as { id: string; name: string; order_index: number }[] }),
        supabase.from("workout_days").select("id, name").in("id", dayIds),
      ]);

      const exById: Record<string, { name: string; order_index: number }> = {};
      (exercises || []).forEach((e) => (exById[e.id] = e));
      const dayName: Record<string, string> = {};
      (days || []).forEach((d) => (dayName[d.id] = d.name));

      const newEntries: Entry[] = list.map((session) => {
        const perExercise: Record<string, { weight: number; reps: number[] }> = {};
        (sets || [])
          .filter((s) => s.session_id === session.id)
          .forEach((s) => {
            const e = (perExercise[s.exercise_id] ||= {
              weight: Number(s.weight),
              reps: [],
            });
            e.reps.push(s.reps);
          });
        return {
          id: session.id,
          date: session.date,
          dayName: dayName[session.day_id] || t("history.workout"),
          exercises: Object.entries(perExercise)
            .sort(
              ([a], [b]) =>
                (exById[a]?.order_index ?? 0) - (exById[b]?.order_index ?? 0)
            )
            .map(([id, v]) => ({ name: exById[id]?.name || t("history.exercise"), ...v })),
        };
      });

      setEntries((prev) => (offset === 0 ? newEntries : [...prev, ...newEntries]));
    } catch (err) {
      console.error(err);
      setError(t("history.err.load"));
    } finally {
      loadingRef.current = false;
      setLoading(false);
    }
  };

  useEffect(() => {
    const init = async () => {
      const { data: userData } = await supabase.auth.getUser();
      if (!userData.user) {
        router.push("/login");
        return;
      }
      setUserId(userData.user.id);
      loadPage(userData.user.id, 0);
    };
    init();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const remove = async (entry: Entry) => {
    if (!confirm(t("history.deleteConfirm", { day: entry.dayName, date: formatShortDate(entry.date) }))) return;
    const { error } = await supabase.from("workout_sessions").delete().eq("id", entry.id);
    if (error) {
      console.error(error);
      setError(t("history.err.delete"));
      return;
    }
    setEntries((prev) => prev.filter((e) => e.id !== entry.id));
  };

  return (
    <div className="min-h-screen bg-background text-foreground">
      <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
        <div className="flex items-center gap-2">
          <Link
            href="/workouts"
            aria-label={t("edit.back")}
            className="p-1.5 rounded-md text-zinc-500 hover:text-foreground hover:bg-zinc-100 dark:hover:bg-zinc-800 transition"
          >
            <ChevronLeft size={18} strokeWidth={1.5} />
          </Link>
          <h1 className="text-xl font-semibold tracking-tight">{t("history.title")}</h1>
        </div>

        {!loading && entries.length === 0 && !error && (
          <p className="text-sm text-zinc-500">
            {t("history.empty")}
          </p>
        )}

        <div className="space-y-3">
          {entries.map((entry) => (
            <div
              key={entry.id}
              className="border border-zinc-200 dark:border-zinc-800 rounded-xl p-4 space-y-2"
            >
              <div className="flex items-center justify-between gap-3">
                <div className="text-sm font-semibold">
                  {formatShortDate(entry.date)}
                  <span className="ml-2 font-normal text-zinc-500 dark:text-zinc-400">
                    {entry.dayName}
                  </span>
                </div>
                <button
                  onClick={() => remove(entry)}
                  aria-label={t("history.delete")}
                  title={t("history.delete")}
                  className="p-1.5 rounded-md text-zinc-300 dark:text-zinc-600 hover:text-red-500 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition"
                >
                  <Trash2 size={15} strokeWidth={1.5} />
                </button>
              </div>
              <div className="space-y-1">
                {entry.exercises.map((e, i) => (
                  <div key={i} className="flex justify-between gap-3 text-sm">
                    <span className="min-w-0 truncate text-zinc-600 dark:text-zinc-300">
                      {e.name}
                    </span>
                    <span className="flex-none tabular-nums text-zinc-500 dark:text-zinc-400">
                      {formatWeight(e.weight, t("unit.kg"), locale)} · {e.reps.join(" · ")}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>

        {error && <p className="text-sm text-red-500">{error}</p>}

        {loading && <p className="text-sm text-zinc-500">{t("common.loading")}</p>}

        {!loading && hasMore && entries.length > 0 && userId && (
          <button
            onClick={() => loadPage(userId, loadedRef.current)}
            className="w-full py-2 rounded-lg text-sm border border-zinc-300 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition"
          >
            {t("history.showOlder")}
          </button>
        )}
      </div>
    </div>
  );
}
