"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronLeft, Pin, Plus, Search, Trash2 } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useI18n } from "@/lib/i18n/client";

// Free-form notes. A note is a title and text.
// Edits save automatically a moment after you stop typing.

type Note = {
  id: string;
  title: string;
  body: string;
  pinned: boolean;
  updated_at: string;
};

const sortNotes = (list: Note[]) =>
  [...list].sort(
    (a, b) =>
      Number(b.pinned) - Number(a.pinned) || b.updated_at.localeCompare(a.updated_at)
  );

const formatDate = (iso: string) => {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()}`;
};

export default function NotesPage() {
  const router = useRouter();
  const { t } = useI18n();
  const [userId, setUserId] = useState<string | null>(null);
  const [notes, setNotes] = useState<Note[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  const [draft, setDraft] = useState<{ title: string; body: string }>({ title: "", body: "" });
  const [status, setStatus] = useState<"saved" | "saving" | "error" | null>(null);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const creating = useRef<Promise<string | null> | null>(null);
  const bodyRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const init = async () => {
      const { data: userData } = await supabase.auth.getUser();
      if (!userData.user) {
        router.push("/login");
        return;
      }
      setUserId(userData.user.id);
      const { data, error } = await supabase
        .from("notes")
        .select("id, title, body, pinned, updated_at")
        .eq("user_id", userData.user.id)
        .order("updated_at", { ascending: false });
      if (error) console.error(error);
      setNotes(sortNotes(data || []));
      setLoading(false);
    };
    init();
  }, [router]);

  // Grow the text area with its content.
  useEffect(() => {
    const el = bodyRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.max(240, el.scrollHeight)}px`;
  }, [draft.body, openId]);

  const open = (note: Note | null) => {
    setOpenId(note ? note.id : "new");
    setDraft({ title: note?.title ?? "", body: note?.body ?? "" });
    setStatus(null);
    creating.current = null;
    window.scrollTo({ top: 0 });
  };

  const save = async (id: string, value: { title: string; body: string }) => {
    if (!userId) return;
    setStatus("saving");
    const now = new Date().toISOString();

    let noteId: string | null = id;
    if (id === "new") {
      if (!value.title.trim() && !value.body.trim()) {
        setStatus(null);
        return;
      }
      // Create the note once, even if several saves start at the same time.
      creating.current ||= (async () => {
        const { data, error } = await supabase
          .from("notes")
          .insert({ user_id: userId, ...value, updated_at: now })
          .select("id, title, body, pinned, updated_at")
          .single();
        if (error || !data) {
          console.error(error);
          return null;
        }
        setNotes((prev) => sortNotes([data, ...prev]));
        setOpenId((current) => (current === "new" ? data.id : current));
        return data.id as string;
      })();
      noteId = await creating.current;
      if (!noteId) {
        creating.current = null;
        setStatus("error");
        return;
      }
    }

    const { error } = await supabase
      .from("notes")
      .update({ ...value, updated_at: now })
      .eq("id", noteId);
    if (error) {
      console.error(error);
      setStatus("error");
      return;
    }
    setNotes((prev) =>
      sortNotes(prev.map((n) => (n.id === noteId ? { ...n, ...value, updated_at: now } : n)))
    );
    setStatus("saved");
  };

  const change = (patch: Partial<{ title: string; body: string }>) => {
    if (!openId) return;
    const value = { ...draft, ...patch };
    setDraft(value);
    setStatus("saving");
    if (saveTimer.current) clearTimeout(saveTimer.current);
    const id = openId;
    saveTimer.current = setTimeout(() => save(id, value), 700);
  };

  const close = async () => {
    if (saveTimer.current && openId) {
      clearTimeout(saveTimer.current);
      saveTimer.current = null;
      await save(openId, draft);
    }
    setOpenId(null);
  };

  const togglePin = async (note: Note) => {
    const pinned = !note.pinned;
    setNotes((prev) => sortNotes(prev.map((n) => (n.id === note.id ? { ...n, pinned } : n))));
    const { error } = await supabase.from("notes").update({ pinned }).eq("id", note.id);
    if (error) console.error(error);
  };

  const remove = async (id: string) => {
    if (!confirm(t("notes.deleteConfirm"))) return;
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = null;
    if (id !== "new") {
      const { error } = await supabase.from("notes").delete().eq("id", id);
      if (error) {
        console.error(error);
        alert(t("notes.err.delete"));
        return;
      }
      setNotes((prev) => prev.filter((n) => n.id !== id));
    }
    setOpenId(null);
  };

  if (loading) {
    return <div className="max-w-3xl mx-auto px-4 py-6 text-sm text-zinc-500">{t("common.loading")}</div>;
  }

  if (openId) {
    const note = notes.find((n) => n.id === openId);
    return (
      <div className="min-h-screen bg-background text-foreground">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <button
              onClick={close}
              className="inline-flex items-center gap-1 -ml-1.5 p-1.5 rounded-md text-sm text-zinc-500 hover:text-foreground hover:bg-zinc-100 dark:hover:bg-zinc-800 transition"
            >
              <ChevronLeft size={18} strokeWidth={1.5} /> {t("notes.title")}
            </button>
            <div className="flex items-center gap-1">
              <span className="text-xs text-zinc-400 mr-2">
                {status === "saving" && t("common.saving")}
                {status === "saved" && t("common.saved")}
                {status === "error" && <span className="text-red-500">{t("notes.notSaved")}</span>}
              </span>
              {note && (
                <button
                  onClick={() => togglePin(note)}
                  aria-label={note.pinned ? t("notes.unpin") : t("notes.pin")}
                  title={note.pinned ? t("notes.unpin") : t("notes.pin")}
                  className={`p-1.5 rounded-md hover:bg-zinc-100 dark:hover:bg-zinc-800 transition ${
                    note.pinned ? "text-amber-500" : "text-zinc-400 hover:text-foreground"
                  }`}
                >
                  <Pin size={16} strokeWidth={1.5} fill={note.pinned ? "currentColor" : "none"} />
                </button>
              )}
              <button
                onClick={() => remove(openId)}
                aria-label={t("notes.delete")}
                title={t("notes.delete")}
                className="p-1.5 rounded-md text-zinc-400 hover:text-red-500 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition"
              >
                <Trash2 size={16} strokeWidth={1.5} />
              </button>
            </div>
          </div>

          <input
            value={draft.title}
            onChange={(e) => change({ title: e.target.value })}
            placeholder={t("notes.titlePlaceholder")}
            autoFocus={openId === "new"}
            className="w-full bg-transparent text-xl font-semibold tracking-tight placeholder:text-zinc-300 dark:placeholder:text-zinc-600 focus:outline-none"
          />
          <textarea
            ref={bodyRef}
            value={draft.body}
            onChange={(e) => change({ body: e.target.value })}
            placeholder={t("notes.bodyPlaceholder")}
            className="w-full resize-none bg-transparent text-base sm:text-sm leading-relaxed placeholder:text-zinc-300 dark:placeholder:text-zinc-600 focus:outline-none"
          />
        </div>
      </div>
    );
  }

  const q = query.trim().toLowerCase();
  const shown = q
    ? notes.filter((n) => `${n.title}\n${n.body}`.toLowerCase().includes(q))
    : notes;

  return (
    <div className="min-h-screen bg-background text-foreground">
      <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <h1 className="text-xl font-semibold tracking-tight">{t("notes.title")}</h1>
          <button
            onClick={() => open(null)}
            className="inline-flex items-center gap-1 px-3 py-1.5 text-sm rounded-lg bg-foreground text-background hover:opacity-90 transition"
          >
            <Plus size={15} strokeWidth={1.75} /> {t("notes.new")}
          </button>
        </div>

        {notes.length > 0 && (
          <label className="flex items-center gap-2 border border-zinc-300 dark:border-zinc-700 rounded-lg px-3 py-1.5 focus-within:ring-2 focus-within:ring-foreground/20">
            <Search size={15} strokeWidth={1.5} className="text-zinc-400 flex-none" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t("notes.search")}
              className="flex-1 min-w-0 bg-transparent text-base sm:text-sm focus:outline-none"
            />
          </label>
        )}

        {notes.length === 0 && (
          <p className="text-sm text-zinc-500 dark:text-zinc-400">
            {t("notes.empty")}
          </p>
        )}
        {notes.length > 0 && shown.length === 0 && (
          <p className="text-sm text-zinc-500">{t("notes.nothing")}</p>
        )}

        <div className="space-y-2">
          {shown.map((note) => {
            const preview = note.body.split("\n").filter((l) => l.trim()).slice(0, 2).join(" · ");
            return (
              <button
                key={note.id}
                onClick={() => open(note)}
                className="w-full text-left border border-zinc-200 dark:border-zinc-800 rounded-xl px-4 py-3 hover:bg-zinc-50 dark:hover:bg-zinc-900 transition"
              >
                <div className="flex items-center gap-1.5">
                  {note.pinned && (
                    <Pin size={13} strokeWidth={1.75} className="flex-none text-amber-500" fill="currentColor" />
                  )}
                  <span className="text-sm font-semibold truncate">
                    {note.title.trim() || t("notes.untitled")}
                  </span>
                  <span className="ml-auto flex-none text-xs text-zinc-400">
                    {formatDate(note.updated_at)}
                  </span>
                </div>
                {preview && (
                  <div className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400 truncate">
                    {preview}
                  </div>
                )}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
