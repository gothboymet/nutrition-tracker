"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { useRouter } from "next/navigation";
import { Archive, Pencil, ScanBarcode, Star, X } from "lucide-react";
import BarcodeScanner from "@/components/BarcodeScanner";
import { lookupBarcode, ProductDraft, Warning } from "@/lib/openfoodfacts";
import { useI18n } from "@/lib/i18n/client";
import { TKey } from "@/lib/i18n/dictionaries";

type Product = {
  id: string;
  name: string;
  calories_per_100g: number;
  protein_per_100g: number;
  fat_per_100g: number;
  carbs_per_100g: number;
  fiber_per_100g: number;
  salt_per_100g: number;
  favorite?: boolean;
  barcode?: string | null;
};

const EMPTY_FORM: ProductDraft & { barcode: string } = {
  name: "",
  calories: "",
  protein: "",
  fat: "",
  carbs: "",
  fiber: "",
  salt: "",
  barcode: "",
};

type ScanInfo =
  | { kind: "loading" }
  | { kind: "found"; warnings: Warning[] }
  | { kind: "not-found" }
  | { kind: "error" };

export default function ProductsPage() {
  const router = useRouter();
  const { t } = useI18n();

  const nutrientKey = (field: string) => `nutrient.${field}` as TKey;

  const warningText = (w: Warning) => {
    switch (w.code) {
      case "missing":
        return t("off.missing", { fields: w.fields.map((f) => t(nutrientKey(f))).join(", ") });
      case "kcalMismatch":
        return t("off.kcalMismatch", { listed: w.listed, expected: w.expected });
      case "over100":
        return t("off.over100");
      case "noName":
        return t("off.noName");
    }
  };
  const [products, setProducts] = useState<Product[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState<any>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [scanning, setScanning] = useState(false);
  const [scanInfo, setScanInfo] = useState<ScanInfo | null>(null);

  useEffect(() => {
    const init = async () => {
      const list = await loadProducts();

      // Opened from the day page scanner: /products?barcode=...
      const code = new URLSearchParams(window.location.search).get("barcode");
      if (code) {
        window.history.replaceState(null, "", "/products");
        handleBarcode(code, list);
      }
    };
    init();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleBarcode = async (code: string, list: Product[] = products) => {
    setScanning(false);

    const existing = list.find((p) => p.barcode === code);
    if (existing) {
      alert(t("products.exists", { name: existing.name }));
      startEdit(existing);
      return;
    }

    setForm({ ...EMPTY_FORM, barcode: code });
    setScanInfo({ kind: "loading" });

    try {
      const result = await lookupBarcode(code);
      if (result.found) {
        setForm({ ...result.draft, barcode: code });
        setScanInfo({ kind: "found", warnings: result.warnings });
      } else {
        setScanInfo({ kind: "not-found" });
      }
    } catch (err) {
      console.error(err);
      setScanInfo({ kind: "error" });
    }
  };

  const clearScan = () => {
    setForm({ ...form, barcode: "" });
    setScanInfo(null);
  };

  const toggleFavorite = async (product: Product) => {
    const favorite = !product.favorite;
    setProducts((prev) =>
      prev.map((p) => (p.id === product.id ? { ...p, favorite } : p))
    );

    const { error } = await supabase
      .from("products")
      .update({ favorite })
      .eq("id", product.id);

    if (error) {
      console.error(error);
      alert(t("products.err.favorite"));
      loadProducts();
    }
  };

  const startEdit = (product: Product) => {
  setEditingId(product.id);
  setEditForm({
    name: product.name,
    calories: String(product.calories_per_100g),
    protein: String(product.protein_per_100g),
    fat: String(product.fat_per_100g),
    carbs: String(product.carbs_per_100g),
    fiber: String(product.fiber_per_100g),
    salt: String(product.salt_per_100g),
  });
};

  const saveEdit = async () => {
  if (!editingId) return;

  const { error } = await supabase
    .from("products")
    .update({
      name: editForm.name,
      calories_per_100g: Number(editForm.calories) || 0,
      protein_per_100g: Number(editForm.protein) || 0,
      fat_per_100g: Number(editForm.fat) || 0,
      carbs_per_100g: Number(editForm.carbs) || 0,
      fiber_per_100g: Number(editForm.fiber) || 0,
      salt_per_100g: Number(editForm.salt) || 0,
    })
    .eq("id", editingId);

  if (error) {
    console.error(error);
    alert(t("products.err.save"));
    return;
  }

  setEditingId(null);
  setEditForm(null);
  loadProducts();
};

  const cancelEdit = () => {
  setEditingId(null);
  setEditForm(null);
};

  const loadProducts = async (): Promise<Product[]> => {
    const { data: userData } = await supabase.auth.getUser();
    if (!userData.user) {
      router.push("/login");
      return [];
    }

    const { data } = await supabase
      .from("products")
      .select("*")
      .eq("user_id", userData.user.id)
      .eq("archived", false)
      .order("favorite", { ascending: false })
      .order("created_at", { ascending: false });

    const list: Product[] = data || [];
    setProducts(list);
    return list;
  };

  const addProduct = async () => {
    const { data: userData } = await supabase.auth.getUser();
    if (!userData.user) return;

    if (!form.name.trim()) return;

    const { error } = await supabase.from("products").insert({
      user_id: userData.user.id,
      name: form.name,
      calories_per_100g: Number(form.calories) || 0,
      protein_per_100g: Number(form.protein) || 0,
      fat_per_100g: Number(form.fat) || 0,
      carbs_per_100g: Number(form.carbs) || 0,
      fiber_per_100g: Number(form.fiber) || 0,
      salt_per_100g: Number(form.salt) || 0,
      barcode: form.barcode || null,
    });

    if (error) {
      console.error(error);
      alert(t("products.err.add"));
      return;
    }

    setForm(EMPTY_FORM);
    setScanInfo(null);

    // Came here from the day page scanner: go back to that day.
    let returnToDay = false;
    try {
      returnToDay = !!sessionStorage.getItem("nt:returnDate");
    } catch {}
    if (returnToDay) {
      router.push("/day");
      return;
    }

    loadProducts();
  };

  const archiveProduct = async (id: string) => {
    const { error } = await supabase
      .from("products")
      .update({ archived: true })
      .eq("id", id);

    if (error) {
      console.error(error);
      alert(t("products.err.archive"));
      return;
    }

    loadProducts();
  };

  const inputClass = "w-full border border-black px-3 py-2";

  return (
    <div className="min-h-screen bg-background text-foreground">
      {scanning && (
        <BarcodeScanner
          onDetected={(code) => handleBarcode(code)}
          onClose={() => setScanning(false)}
        />
      )}
      <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-8">
        <h1 className="text-xl font-semibold tracking-tight">
          {t("products.title")}
        </h1>

        <div className="border border-zinc-200 dark:border-zinc-800 rounded-xl p-5 bg-white dark:bg-neutral-950 space-y-4">
          <div className="flex gap-2">
          <input
            placeholder={t("products.name")}
            value={form.name}
            onChange={(e) =>
              setForm({ ...form, name: e.target.value })
            }
            className="flex-1 min-w-0 border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-neutral-900 text-black dark:text-white rounded-lg px-3 py-2 text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-black dark:focus:ring-white transition"
          />
            <button
              onClick={() => setScanning(true)}
              aria-label={t("meal.scan")}
              title={t("meal.scan")}
              className="flex-none px-3 rounded-lg border border-zinc-300 dark:border-zinc-700 text-zinc-500 dark:text-zinc-400 hover:text-foreground hover:bg-zinc-100 dark:hover:bg-zinc-800 transition"
            >
              <ScanBarcode size={18} strokeWidth={1.5} />
            </button>
          </div>

          {form.barcode && (
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
                <span>{t("products.barcode", { code: form.barcode })}</span>
                <button
                  onClick={clearScan}
                  aria-label={t("products.removeBarcode")}
                  className="hover:text-foreground transition"
                >
                  <X size={12} strokeWidth={1.75} />
                </button>
              </div>

              {scanInfo?.kind === "loading" && (
                <p className="text-xs text-zinc-500">{t("products.lookingUp")}</p>
              )}

              {scanInfo?.kind === "found" && (
                <div
                  className={`text-xs rounded-lg px-3 py-2 border space-y-1 ${
                    scanInfo.warnings.length
                      ? "text-amber-800 bg-amber-50 border-amber-200 dark:text-amber-200 dark:bg-amber-950 dark:border-amber-900"
                      : "text-zinc-600 bg-zinc-50 border-zinc-200 dark:text-zinc-300 dark:bg-zinc-900 dark:border-zinc-800"
                  }`}
                >
                  <p>{t("products.offFilled")}</p>
                  {scanInfo.warnings.map((w) => (
                    <p key={w.code} className="font-medium">{warningText(w)}</p>
                  ))}
                </div>
              )}

              {scanInfo?.kind === "not-found" && (
                <p className="text-xs rounded-lg px-3 py-2 border text-zinc-600 bg-zinc-50 border-zinc-200 dark:text-zinc-300 dark:bg-zinc-900 dark:border-zinc-800">
                  {t("products.offNotFound")}
                </p>
              )}

              {scanInfo?.kind === "error" && (
                <p className="text-xs rounded-lg px-3 py-2 border text-red-600 bg-red-50 border-red-200 dark:text-red-300 dark:bg-red-950 dark:border-red-900">
                  {t("products.offError")}
                </p>
              )}
            </div>
          )}

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            {[
              { key: "calories", label: t("unit.kcal") },
              { key: "protein", label: t("nutrient.protein") },
              { key: "fat", label: t("nutrient.fat") },
              { key: "carbs", label: t("nutrient.carbs") },
              { key: "fiber", label: t("nutrient.fiber") },
              { key: "salt", label: t("nutrient.salt") },
            ].map((field) => (
              <div key={field.key} className="space-y-1">
                <label className="text-xs text-zinc-500 dark:text-zinc-400">
                  {t("products.perHundred", { label: field.label })}
                </label>
                <input
                  type="number"
                  value={form[field.key as keyof ProductDraft]}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      [field.key]: e.target.value,
                    })
                  }
                  className="w-full border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-neutral-900 text-black dark:text-white rounded-lg px-2 py-1.5 text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-black dark:focus:ring-white transition"
                />
              </div>
            ))}
          </div>

          <button
            onClick={addProduct}
            className="
              w-full
              bg-black text-white
              hover:bg-zinc-800
              dark:bg-white dark:text-black
              dark:hover:bg-gray-200
              py-2 rounded-lg text-sm
              transition
            "
          >
            {t("products.add")}
          </button>
        </div>

        <div className="space-y-2">
          {products.map((p) => (
            <div
              key={p.id}
              className="border border-zinc-200 dark:border-zinc-800 rounded-xl p-4 bg-white dark:bg-neutral-950 space-y-3"
            >
              {editingId === p.id ? (
                <>
                  <input
                    value={editForm.name}
                    onChange={(e) =>
                      setEditForm({ ...editForm, name: e.target.value })
                    }
                    className="w-full border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-neutral-900 text-black dark:text-white rounded-lg px-3 py-2 text-base sm:text-sm"
                  />

                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                    {[
                      { key: "calories", label: t("unit.kcal") },
                      { key: "protein", label: t("nutrient.protein") },
                      { key: "fat", label: t("nutrient.fat") },
                      { key: "carbs", label: t("nutrient.carbs") },
                      { key: "fiber", label: t("nutrient.fiber") },
                      { key: "salt", label: t("nutrient.salt") },
                    ].map((field) => (
                      <input
                        key={field.key}
                        type="number"
                        value={editForm[field.key]}
                        onChange={(e) =>
                          setEditForm({
                            ...editForm,
                            [field.key]: e.target.value,
                          })
                        }
                        placeholder={field.label}
                        className="border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-neutral-900 text-black dark:text-white rounded-lg px-2 py-1.5 text-base sm:text-sm"
                      />
                    ))}
                  </div>

                  <div className="flex gap-3 text-xs">
                    <button
                      onClick={saveEdit}
                      className="
                        text-zinc-500 dark:text-zinc-400
                        hover:text-black dark:hover:text-white
                        transition font-medium
                      "
                    >
                      {t("common.save")}
                    </button>

                    <button
                      onClick={cancelEdit}
                      className="
                        text-zinc-500 dark:text-zinc-400
                        hover:text-black dark:hover:text-white
                        transition
                      "
                    >
                      {t("common.cancel")}
                    </button>
                  </div>
                </>
              ) : (
                <div className="flex justify-between items-start gap-3">
                  <div className="flex items-start gap-2 min-w-0">
                    <button
                      onClick={() => toggleFavorite(p)}
                      aria-label={p.favorite ? t("products.favRemove") : t("products.favAdd")}
                      title={p.favorite ? t("products.favRemove") : t("products.favAdd")}
                      className={`flex-none mt-0.5 transition ${
                        p.favorite
                          ? "text-amber-500"
                          : "text-zinc-300 dark:text-zinc-600 hover:text-amber-500"
                      }`}
                    >
                      <Star
                        size={16}
                        strokeWidth={1.75}
                        fill={p.favorite ? "currentColor" : "none"}
                      />
                    </button>
                  <div className="min-w-0">
                    <div className="text-sm font-medium">
                      {p.name}
                    </div>
                    <div className="text-xs text-zinc-500 mt-1">
                      {p.calories_per_100g} {t("unit.kcal")} · {t("abbr.protein")}{" "}
                      {p.protein_per_100g} · {t("abbr.fat")} {p.fat_per_100g} ·{" "}
                      {t("abbr.carbs")} {p.carbs_per_100g} · {t("nutrient.fiber")}{" "}
                      {p.fiber_per_100g} · {t("nutrient.salt")} {p.salt_per_100g}
                    </div>
                  </div>
                  </div>

                  <div className="flex-none flex gap-3">
                    <button
                      onClick={() => startEdit(p)}
                      aria-label={t("common.edit")}
                      title={t("common.edit")}
                      className="p-1.5 -m-1 rounded-md text-zinc-400 dark:text-zinc-500 hover:text-foreground hover:bg-zinc-100 dark:hover:bg-zinc-800 transition"
                    >
                      <Pencil size={15} strokeWidth={1.5} />
                    </button>

                    <button
                      onClick={() => {
                        const confirmed = confirm(t("products.archiveConfirm"));
                        if (!confirmed) return;
                        archiveProduct(p.id);
                      }}
                      aria-label={t("products.archive")}
                      title={t("products.archive")}
                      className="p-1.5 -m-1 rounded-md text-zinc-400 dark:text-zinc-500 hover:text-foreground hover:bg-zinc-100 dark:hover:bg-zinc-800 transition"
                    >
                      <Archive size={15} strokeWidth={1.5} />
                    </button>
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}