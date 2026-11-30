"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowDown, ArrowUp, ChevronDown, Pencil, Plus, Ruler, Trash2 } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { addDays, localDateString } from "@/lib/date";
import { targetsForProfile, leanMass, navyBodyFat, Sex } from "@/lib/calculations";
import { useI18n } from "@/lib/i18n/client";
import MeasurementChart from "@/components/profile/MeasurementChart";

// Body measurements, taken about once a month. Each user has their own list
// of measurements (fields); every entry stores a date, weight and values.

type Field = { id: string; name: string; order_index: number; kind: string | null };

// Starter list: positions of the fields the body-fat formula needs.
const DEFAULT_KINDS: Record<number, string> = { 0: "neck", 4: "navel", 5: "hips" };
type Entry = {
  id: string;
  date: string;
  weight: number | null;
  values: Record<string, number>; // field id -> cm
};

const MONTH_DAYS = 30;
const DUE_AFTER_DAYS = 28;

const inputClass =
  "w-full bg-background border border-zinc-300 dark:border-zinc-700 rounded-lg px-2.5 py-1.5 text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-foreground/20";

const parse = (v: string) => {
  const n = Number(v.replace(",", "."));
  return Number.isFinite(n) && n > 0 ? n : null;
};

const daysBetween = (a: string, b: string) =>
  Math.round(
    (Date.UTC(+b.slice(0, 4), +b.slice(5, 7) - 1, +b.slice(8, 10)) -
      Date.UTC(+a.slice(0, 4), +a.slice(5, 7) - 1, +a.slice(8, 10))) /
      86400000
  );

const fmtDate = (d: string) => `${d.slice(8, 10)}.${d.slice(5, 7)}.${d.slice(0, 4)}`;

export default function Measurements({
  onWeightSaved,
  height,
  sex,
}: {
  /** Called when a new latest entry changes the profile weight. */
  onWeightSaved?: (weight: number) => void;
  /** From the profile; needed for the lean-mass estimate. */
  height: number | null;
  sex: Sex | null;
}) {
  const { t, locale } = useI18n();
  const [userId, setUserId] = useState<string | null>(null);
  const [fields, setFields] = useState<Field[]>([]);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Form (new entry or editing an existing one)
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formDate, setFormDate] = useState(localDateString());
  const [formWeight, setFormWeight] = useState("");
  const [formValues, setFormValues] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);

  const [openEntry, setOpenEntry] = useState<string | null>(null);
  const [chartField, setChartField] = useState<string>("weight");
  const [showAll, setShowAll] = useState(false);

  // Field list editor
  const [listOpen, setListOpen] = useState(false);
  const [listDraft, setListDraft] = useState<{ id: string; name: string; isNew?: boolean }[]>([]);
  const [removed, setRemoved] = useState<string[]>([]);

  const num = (n: number) => n.toLocaleString(locale, { maximumFractionDigits: 1 });

  const load = async (uid: string) => {
    const { data: f, error: fErr } = await supabase
      .from("measurement_fields")
      .select("id, name, order_index, archived, kind")
      .eq("user_id", uid)
      .order("order_index", { ascending: true });
    if (fErr) throw fErr;

    let fieldRows = f || [];

    // First visit: a starter list in the user's language. Not re-created if
    // the user later removes everything.
    if (fieldRows.length === 0) {
      const names = t("meas.defaults").split("|");
      const { data: created, error: cErr } = await supabase
        .from("measurement_fields")
        .insert(
          names.map((name, i) => ({
            user_id: uid,
            name,
            order_index: i,
            kind: DEFAULT_KINDS[i] ?? null,
          }))
        )
        .select("id, name, order_index, archived, kind");
      if (cErr) throw cErr;
      fieldRows = created || [];
    }

    const { data: s, error: sErr } = await supabase
      .from("measurement_sessions")
      .select("id, date, weight")
      .eq("user_id", uid)
      .order("date", { ascending: false })
      .order("created_at", { ascending: false });
    if (sErr) throw sErr;

    const sessions = s || [];
    const values: Record<string, Record<string, number>> = {};
    for (let i = 0; i < sessions.length; i += 50) {
      const ids = sessions.slice(i, i + 50).map((x) => x.id);
      const { data: v, error: vErr } = await supabase
        .from("measurement_values")
        .select("session_id, field_id, value")
        .in("session_id", ids);
      if (vErr) throw vErr;
      (v || []).forEach((row) => {
        (values[row.session_id] ||= {})[row.field_id] = Number(row.value);
      });
    }

    setFields(fieldRows.filter((x) => !x.archived));
    setEntries(
      sessions.map((x) => ({
        id: x.id,
        date: x.date,
        weight: x.weight === null ? null : Number(x.weight),
        values: values[x.id] || {},
      }))
    );
  };

  useEffect(() => {
    const init = async () => {
      const { data } = await supabase.auth.getUser();
      if (!data.user) return;
      setUserId(data.user.id);
      try {
        await load(data.user.id);
      } catch (err) {
        console.error(err);
        setError(t("meas.err.load"));
      }
      setLoading(false);
    };
    init();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const latest = entries[0];
  const today = localDateString();
  const daysSince = latest ? daysBetween(latest.date, today) : null;
  const due = daysSince === null || daysSince >= DUE_AFTER_DAYS;

  const previousOf = (date: string, excludeId?: string | null) =>
    entries.find((e) => e.id !== excludeId && e.date < date) ??
    entries.find((e) => e.id !== excludeId && e.date === date);

  const openNew = async () => {
    setEditingId(null);
    setFormDate(today);
    setFormValues({});
    // Prefill weight from the profile.
    if (userId) {
      const { data } = await supabase
        .from("profiles")
        .select("weight")
        .eq("user_id", userId)
        .maybeSingle();
      setFormWeight(data?.weight ? String(data.weight) : "");
    }
    setError(null);
    setFormOpen(true);
  };

  const openEdit = (entry: Entry) => {
    setEditingId(entry.id);
    setFormDate(entry.date);
    setFormWeight(entry.weight ? String(entry.weight) : "");
    const v: Record<string, string> = {};
    Object.entries(entry.values).forEach(([k, n]) => (v[k] = String(n)));
    setFormValues(v);
    setError(null);
    setFormOpen(true);
  };

  // Keep the profile weight (and today's targets) in step with the newest entry.
  const syncProfileWeight = async (weight: number) => {
    if (!userId) return;
    const { data: profile } = await supabase
      .from("profiles")
      .select("*")
      .eq("user_id", userId)
      .maybeSingle();
    if (!profile || Number(profile.weight) === weight) return;

    const { error: pErr } = await supabase
      .from("profiles")
      .update({ weight, updated_at: new Date().toISOString() })
      .eq("user_id", userId);
    if (pErr) throw pErr;

    const targets = targetsForProfile({ ...profile, weight });
    await supabase.from("days").update(targets).eq("user_id", userId).gte("date", today);
    onWeightSaved?.(weight);
  };

  const save = async () => {
    if (!userId || savingRef.current) return;

    const values = fields
      .map((f) => ({ field_id: f.id, value: parse(formValues[f.id] ?? "") }))
      .filter((v): v is { field_id: string; value: number } => v.value !== null);
    const weight = parse(formWeight);

    if (!formDate) {
      setError(t("meas.err.date"));
      return;
    }
    if (values.length === 0 && weight === null) {
      setError(t("meas.err.empty"));
      return;
    }

    savingRef.current = true;
    setSaving(true);
    setError(null);

    try {
      let sessionId = editingId;
      if (sessionId) {
        const { error: uErr } = await supabase
          .from("measurement_sessions")
          .update({ date: formDate, weight })
          .eq("id", sessionId);
        if (uErr) throw uErr;
        const { error: dErr } = await supabase
          .from("measurement_values")
          .delete()
          .eq("session_id", sessionId);
        if (dErr) throw dErr;
      } else {
        const { data: s, error: iErr } = await supabase
          .from("measurement_sessions")
          .insert({ user_id: userId, date: formDate, weight })
          .select("id")
          .single();
        if (iErr || !s) throw iErr;
        sessionId = s.id;
      }

      if (values.length) {
        const { error: vErr } = await supabase
          .from("measurement_values")
          .insert(values.map((v) => ({ ...v, user_id: userId, session_id: sessionId })));
        if (vErr) throw vErr;
      }

      // Only the newest entry updates the profile weight.
      const isLatest = !entries.some((e) => e.id !== sessionId && e.date > formDate);
      if (weight !== null && isLatest) await syncProfileWeight(weight);

      await load(userId);
      setFormOpen(false);
      setEditingId(null);
      setOpenEntry(sessionId);
    } catch (err) {
      console.error(err);
      setError(t("meas.err.save"));
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const remove = async (entry: Entry) => {
    if (!confirm(t("meas.deleteConfirm", { date: fmtDate(entry.date) }))) return;
    const { error: dErr } = await supabase
      .from("measurement_sessions")
      .delete()
      .eq("id", entry.id);
    if (dErr) {
      console.error(dErr);
      setError(t("meas.err.delete"));
      return;
    }
    if (userId) await load(userId);
    setFormOpen(false);
    setEditingId(null);
  };

  const openList = () => {
    setListDraft(fields.map((f) => ({ id: f.id, name: f.name })));
    setRemoved([]);
    setListOpen(true);
  };

  const moveField = (i: number, dir: -1 | 1) => {
    const j = i + dir;
    if (j < 0 || j >= listDraft.length) return;
    const copy = [...listDraft];
    [copy[i], copy[j]] = [copy[j], copy[i]];
    setListDraft(copy);
  };

  const saveList = async () => {
    if (!userId || savingRef.current) return;
    if (listDraft.some((f) => !f.name.trim())) {
      setError(t("meas.err.fieldName"));
      return;
    }
    savingRef.current = true;
    setSaving(true);
    setError(null);
    try {
      if (listDraft.length) {
        const { error: uErr } = await supabase.from("measurement_fields").upsert(
          listDraft.map((f, i) => ({
            id: f.id,
            user_id: userId,
            name: f.name.trim(),
            order_index: i,
            archived: false,
          }))
        );
        if (uErr) throw uErr;
      }
      if (removed.length) {
        // Archived, not deleted: old entries keep their values.
        const { error: aErr } = await supabase
          .from("measurement_fields")
          .update({ archived: true })
          .in("id", removed);
        if (aErr) throw aErr;
      }
      await load(userId);
      setListOpen(false);
    } catch (err) {
      console.error(err);
      setError(t("meas.err.save"));
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  if (loading) return null;

  const shown = showAll ? entries : entries.slice(0, 3);
  const nextDate = latest ? addDays(latest.date, MONTH_DAYS) : null;
  const prevForForm = previousOf(formDate, editingId);

  return (
    <div className="border border-zinc-200 dark:border-zinc-800 rounded-xl p-6 bg-white dark:bg-neutral-950 space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold tracking-tight flex items-center gap-2">
            <Ruler size={18} strokeWidth={1.5} />
            {t("meas.title")}
          </h2>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">{t("meas.howTo")}</p>
        </div>
        {!formOpen && !listOpen && (
          <button
            onClick={openList}
            className="flex-none text-xs text-zinc-500 dark:text-zinc-400 hover:text-foreground underline underline-offset-2"
          >
            {t("meas.editList")}
          </button>
        )}
      </div>

      {/* Status */}
      <div
        className={`rounded-lg px-3 py-2.5 text-sm ${
          due
            ? "bg-amber-50 text-amber-800 dark:bg-amber-950 dark:text-amber-200"
            : "bg-zinc-50 text-zinc-600 dark:bg-neutral-900/50 dark:text-zinc-300"
        }`}
      >
        {!latest
          ? t("meas.none")
          : due
          ? t("meas.due", { date: fmtDate(latest.date) })
          : t("meas.next", { date: fmtDate(latest.date), next: fmtDate(nextDate as string) })}
      </div>

      {!formOpen && !listOpen && (
        <button
          onClick={openNew}
          className={`w-full flex items-center justify-center gap-1.5 py-2.5 rounded-lg text-sm transition ${
            due
              ? "bg-foreground text-background hover:opacity-90 font-medium"
              : "border border-zinc-300 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-neutral-900"
          }`}
        >
          <Plus size={16} strokeWidth={1.75} />
          {t("meas.new")}
        </button>
      )}

      {/* Entry form */}
      {formOpen && (
        <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-neutral-900/50 p-4 space-y-3">
          <div className="text-sm font-medium">
            {editingId ? t("meas.editTitle") : t("meas.newTitle")}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <label className="space-y-1 min-w-0">
              <span className="text-xs text-zinc-500">{t("meas.date")}</span>
              <input
                type="date"
                value={formDate}
                max={today}
                onChange={(e) => setFormDate(e.target.value)}
                className={`${inputClass} min-w-0 appearance-none`}
              />
            </label>
            <label className="space-y-1 min-w-0">
              <span className="text-xs text-zinc-500">{t("meas.weight")}</span>
              <input
                inputMode="decimal"
                value={formWeight}
                placeholder={prevForForm?.weight ? num(prevForForm.weight) : ""}
                onChange={(e) => setFormWeight(e.target.value)}
                className={inputClass}
              />
            </label>
          </div>

          <div className="grid grid-cols-1 min-[420px]:grid-cols-2 gap-x-3 gap-y-2">
            {fields.map((f) => (
              <label key={f.id} className="flex items-center justify-between gap-3">
                <span className="flex-1 min-w-0 text-sm text-zinc-600 dark:text-zinc-300 [hyphens:none] break-words">
                  {f.name}
                </span>
                <span className="flex-none flex items-center gap-1">
                  <input
                    inputMode="decimal"
                    value={formValues[f.id] ?? ""}
                    placeholder={
                      prevForForm?.values[f.id] !== undefined ? num(prevForForm.values[f.id]) : ""
                    }
                    onChange={(e) => setFormValues({ ...formValues, [f.id]: e.target.value })}
                    className={`${inputClass.replace("w-full", "")} w-20 text-right`}
                  />
                  <span className="text-xs text-zinc-400 w-5">{t("meas.cm")}</span>
                </span>
              </label>
            ))}
          </div>

          {fields.length === 0 && (
            <p className="text-xs text-zinc-500">{t("meas.noFields")}</p>
          )}

          <p className="text-xs text-zinc-400">{t("meas.formHint")}</p>

          <div className="flex gap-2">
            <button
              onClick={save}
              disabled={saving}
              className="flex-1 py-2 rounded-lg text-sm bg-foreground text-background hover:opacity-90 transition disabled:opacity-50"
            >
              {saving ? t("common.saving") : t("common.save")}
            </button>
            <button
              onClick={() => {
                setFormOpen(false);
                setEditingId(null);
                setError(null);
              }}
              className="px-4 py-2 rounded-lg text-sm border border-zinc-300 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-neutral-900 transition"
            >
              {t("common.cancel")}
            </button>
          </div>
        </div>
      )}

      {/* Field list editor */}
      {listOpen && (
        <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-neutral-900/50 p-4 space-y-2">
          <div className="text-sm font-medium">{t("meas.listTitle")}</div>
          <p className="text-xs text-zinc-400">{t("meas.listHint")}</p>
          {listDraft.map((f, i) => (
            <div key={f.id} className="flex items-center gap-1">
              <input
                value={f.name}
                onChange={(e) =>
                  setListDraft(listDraft.map((x) => (x.id === f.id ? { ...x, name: e.target.value } : x)))
                }
                className={`${inputClass} flex-1 min-w-0`}
              />
              <button
                onClick={() => moveField(i, -1)}
                aria-label={t("meas.moveUp")}
                className="p-1.5 rounded-md text-zinc-400 hover:text-foreground hover:bg-zinc-100 dark:hover:bg-zinc-800"
              >
                <ArrowUp size={15} strokeWidth={1.5} />
              </button>
              <button
                onClick={() => moveField(i, 1)}
                aria-label={t("meas.moveDown")}
                className="p-1.5 rounded-md text-zinc-400 hover:text-foreground hover:bg-zinc-100 dark:hover:bg-zinc-800"
              >
                <ArrowDown size={15} strokeWidth={1.5} />
              </button>
              <button
                onClick={() => {
                  setListDraft(listDraft.filter((x) => x.id !== f.id));
                  if (!f.isNew) setRemoved([...removed, f.id]);
                }}
                aria-label={t("meas.removeField")}
                className="p-1.5 rounded-md text-zinc-400 hover:text-red-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"
              >
                <Trash2 size={15} strokeWidth={1.5} />
              </button>
            </div>
          ))}
          <button
            onClick={() =>
              setListDraft([...listDraft, { id: crypto.randomUUID(), name: "", isNew: true }])
            }
            className="inline-flex items-center gap-1 text-sm text-zinc-500 hover:text-foreground"
          >
            <Plus size={14} strokeWidth={1.75} /> {t("meas.addField")}
          </button>
          <div className="flex gap-2 pt-1">
            <button
              onClick={saveList}
              disabled={saving}
              className="flex-1 py-2 rounded-lg text-sm bg-foreground text-background hover:opacity-90 transition disabled:opacity-50"
            >
              {saving ? t("common.saving") : t("common.save")}
            </button>
            <button
              onClick={() => {
                setListOpen(false);
                setError(null);
              }}
              className="px-4 py-2 rounded-lg text-sm border border-zinc-300 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-neutral-900 transition"
            >
              {t("common.cancel")}
            </button>
          </div>
        </div>
      )}

      {error && <p className="text-sm text-red-500">{error}</p>}

      {/* History */}
      {entries.length > 0 && !formOpen && !listOpen && (
        <div className="space-y-2">
          {entries.length >= 2 && (() => {
            const byKind = (k: string) => fields.find((f) => f.kind === k)?.id;
            const neckId = byKind("neck");
            const navelId = byKind("navel");
            const hipsId = byKind("hips");
            const bodyFatOf = (e: Entry) =>
              sex && height && neckId && navelId
                ? navyBodyFat({
                    sex,
                    height,
                    neck: e.values[neckId],
                    navel: e.values[navelId],
                    hips: hipsId ? e.values[hipsId] : null,
                  })
                : null;
            const canCompose = entries.some((e) => bodyFatOf(e) !== null);
            const valueOf = (e: Entry): number | null | undefined => {
              if (chartField === "weight") return e.weight;
              if (chartField === "bodyfat") return bodyFatOf(e);
              if (chartField === "lean") {
                const bf = bodyFatOf(e);
                return bf !== null && e.weight ? leanMass(e.weight, bf) : null;
              }
              return e.values[chartField];
            };
            const pts = [...entries]
              .reverse()
              .map((e) => ({ date: e.date, value: valueOf(e) }))
              .filter((p): p is { date: string; value: number } => p.value != null);

            // Fastest lean-mass gain over a 2–3 month stretch.
            let best: { from: string; to: string; gain: number } | null = null;
            if (chartField === "lean") {
              for (let i = 0; i < pts.length; i++)
                for (let j = i + 1; j < pts.length; j++) {
                  const days = daysBetween(pts[i].date, pts[j].date);
                  const gain = pts[j].value - pts[i].value;
                  if (days >= 50 && days <= 100 && gain > 0 && (!best || gain > best.gain))
                    best = { from: pts[i].date, to: pts[j].date, gain };
                }
            }
            const unit =
              chartField === "weight" || chartField === "lean"
                ? t("unit.kg")
                : chartField === "bodyfat"
                ? "%"
                : t("meas.cm");
            return (
              <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 p-3 space-y-2">
                <label className="flex items-center justify-between gap-3">
                  <span className="text-xs text-zinc-500 dark:text-zinc-400">{t("meas.chart")}</span>
                  <select
                    value={chartField}
                    onChange={(e) => setChartField(e.target.value)}
                    className="min-w-0 max-w-[70%] bg-background border border-zinc-300 dark:border-zinc-700 rounded-lg px-2 py-1 text-base sm:text-sm"
                  >
                    <option value="weight">{t("meas.weight")}</option>
                    {canCompose && <option value="lean">{t("meas.lean")}</option>}
                    {canCompose && <option value="bodyfat">{t("meas.bodyfat")}</option>}
                    {fields.map((f) => (
                      <option key={f.id} value={f.id}>{f.name}</option>
                    ))}
                  </select>
                </label>
                {pts.length >= 2 ? (
                  <MeasurementChart points={pts} unit={unit} locale={locale} />
                ) : (
                  <p className="text-xs text-zinc-400">{t("meas.chartEmpty")}</p>
                )}
                {best && (
                  <p className="text-xs text-zinc-600 dark:text-zinc-300">
                    {t("meas.bestGain", {
                      from: fmtDate(best.from),
                      to: fmtDate(best.to),
                      gain: num(best.gain),
                    })}
                  </p>
                )}
                {(chartField === "lean" || chartField === "bodyfat") && (
                  <p className="text-xs text-zinc-400 leading-relaxed">{t("meas.estimateNote")}</p>
                )}
                {!canCompose && (
                  <p className="text-xs text-zinc-400">
                    {t(sex === "female" ? "meas.composeNeedF" : "meas.composeNeed")}
                  </p>
                )}
              </div>
            );
          })()}

          <div className="text-xs text-zinc-500 dark:text-zinc-400">{t("meas.history")}</div>
          {shown.map((entry) => {
            const prev = previousOf(entry.date, entry.id);
            const isOpen = openEntry === entry.id;
            const delta = (now?: number | null, before?: number | null) => {
              if (now == null || before == null) return null;
              const d = Math.round((now - before) * 10) / 10;
              if (d === 0) return "±0";
              return `${d > 0 ? "+" : "−"}${num(Math.abs(d))}`;
            };
            const wDelta = delta(entry.weight, prev?.weight);
            return (
              <div key={entry.id} className="rounded-lg border border-zinc-200 dark:border-zinc-800">
                <button
                  onClick={() => setOpenEntry(isOpen ? null : entry.id)}
                  aria-expanded={isOpen}
                  className="w-full flex items-center justify-between gap-3 px-3 py-2.5 text-sm"
                >
                  <span className="font-medium">{fmtDate(entry.date)}</span>
                  <span className="flex items-center gap-2 text-zinc-500 dark:text-zinc-400 tabular-nums">
                    {entry.weight != null && (
                      <span>
                        {num(entry.weight)} {t("unit.kg")}
                        {wDelta && <span className="ml-1 text-xs">{wDelta}</span>}
                      </span>
                    )}
                    <ChevronDown
                      size={16}
                      strokeWidth={1.5}
                      className={`transition-transform ${isOpen ? "rotate-180" : ""}`}
                    />
                  </span>
                </button>
                {isOpen && (
                  <div className="border-t border-zinc-200 dark:border-zinc-800 px-3 py-2.5 space-y-1.5">
                    {fields
                      .filter((f) => entry.values[f.id] !== undefined)
                      .map((f) => {
                        const d = delta(entry.values[f.id], prev?.values[f.id]);
                        return (
                          <div key={f.id} className="flex justify-between gap-3 text-sm">
                            <span className="text-zinc-600 dark:text-zinc-300 min-w-0">{f.name}</span>
                            <span className="flex-none tabular-nums">
                              {num(entry.values[f.id])} {t("meas.cm")}
                              <span className="inline-block w-12 text-right text-xs text-zinc-400">
                                {d ?? ""}
                              </span>
                            </span>
                          </div>
                        );
                      })}
                    <div className="flex gap-4 pt-1.5">
                      <button
                        onClick={() => openEdit(entry)}
                        className="inline-flex items-center gap-1 text-xs text-zinc-500 hover:text-foreground"
                      >
                        <Pencil size={13} strokeWidth={1.5} /> {t("common.edit")}
                      </button>
                      <button
                        onClick={() => remove(entry)}
                        className="inline-flex items-center gap-1 text-xs text-zinc-500 hover:text-red-500"
                      >
                        <Trash2 size={13} strokeWidth={1.5} /> {t("meas.delete")}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
          {entries.length > 3 && (
            <button
              onClick={() => setShowAll(!showAll)}
              className="text-xs text-zinc-500 hover:text-foreground underline underline-offset-2"
            >
              {showAll ? t("meas.showLess") : t("meas.showAll", { n: entries.length })}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
