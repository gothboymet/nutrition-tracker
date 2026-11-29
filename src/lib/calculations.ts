// Daily targets from weight, height, calories and mode.
//
// Protein: grams per kg of "reference weight" by mode.
// Fat:     a share of calories by mode, but at least 0.6 g per kg of
//          reference weight (needed for hormones on very low calories).
// Fiber:   14 g per 1000 kcal.
// Carbs:   whatever calories are left. Food labels count fiber as 2 kcal/g,
//          so fiber calories are subtracted too — otherwise the carb target
//          can never be met while hitting the calorie target.
// Salt:    5–7 g a day is fine (people who train lose salt with sweat);
//          above 7 g is shown as too much.
//
// Reference weight: real weight, but for BMI above 25 the weight a BMI of 25
// would give at this height, so protein isn't inflated by excess fat.

export type Mode = "cut" | "maintain" | "bulk";

export const MODES: Mode[] = ["cut", "maintain", "bulk"];

const PROTEIN_PER_KG: Record<Mode, number> = { cut: 2.2, maintain: 2.0, bulk: 2.0 };
const FAT_SHARE: Record<Mode, number> = { cut: 0.25, maintain: 0.3, bulk: 0.25 };
const FAT_MIN_PER_KG = 0.6;
const FIBER_PER_1000_KCAL = 14;
export const SALT_TARGET = 5;
export const SALT_WARN = 7;

export const referenceWeight = (weight: number, height?: number | null) => {
  if (!height || height <= 0) return weight;
  const m = height / 100;
  return Math.min(weight, 25 * m * m);
};

const round1 = (n: number) => Math.round(n * 10) / 10;

export function calculateTargets({
  weight,
  height,
  calories,
  mode,
}: {
  weight: number;
  height?: number | null;
  calories: number;
  mode: Mode;
}) {
  const safeMode: Mode = MODES.includes(mode) ? mode : "maintain";
  const ref = referenceWeight(weight, height);

  const protein = PROTEIN_PER_KG[safeMode] * ref;
  const fat = Math.max((calories * FAT_SHARE[safeMode]) / 9, FAT_MIN_PER_KG * ref);
  const fiber = (FIBER_PER_1000_KCAL * calories) / 1000;
  const carbs = Math.max(0, (calories - protein * 4 - fat * 9 - fiber * 2) / 4);

  return {
    calorie_target: Math.round(calories),
    protein_target: round1(protein),
    fat_target: round1(fat),
    carb_target: round1(carbs),
    fiber_target: round1(fiber),
    salt_min: SALT_TARGET,
    salt_max: SALT_WARN,
  };
}

// ---- Calorie calculator (nothing here is stored) ----

export type CalcInput = {
  sex: "male" | "female";
  age: number;
  height: number;
  weight: number;
  /** Multiplier from average daily steps. */
  stepsFactor: number;
  strengthMinutesPerWeek: number;
  otherMinutesPerWeek: number;
  mode: Mode;
};

export const STEP_LEVELS = [
  { factor: 1.2, label: "< 5 000" },
  { factor: 1.3, label: "5 000 – 7 500" },
  { factor: 1.4, label: "7 500 – 10 000" },
  { factor: 1.5, label: "10 000 – 12 500" },
  { factor: 1.6, label: "> 12 500" },
];

const GOAL_ADJUST: Record<Mode, number> = { cut: -0.2, maintain: 0, bulk: 0.1 };

/** Mifflin–St Jeor BMR × steps factor + training, adjusted for the goal. */
export function estimateCalories(i: CalcInput): number | null {
  if (!(i.age > 0 && i.height > 0 && i.weight > 0)) return null;
  const bmr =
    10 * i.weight + 6.25 * i.height - 5 * i.age + (i.sex === "male" ? 5 : -161);
  // Net extra kcal per minute above rest, per kg: strength ≈ 0.06, other sport ≈ 0.09.
  const training =
    (0.06 * i.weight * Math.max(0, i.strengthMinutesPerWeek) +
      0.09 * i.weight * Math.max(0, i.otherMinutesPerWeek)) /
    7;
  const tdee = bmr * Math.min(1.9, i.stepsFactor) + training;
  const goal = tdee * (1 + GOAL_ADJUST[i.mode]);
  const floor = Math.max(bmr, i.sex === "male" ? 1500 : 1200);
  return Math.round(Math.max(goal, floor) / 50) * 50;
}

// ---- Body composition estimate (US Navy circumference method) ----
//
// Men: neck + belly at the navel + height. Women: also hips (widest point of
// the glutes). Accurate to roughly ±3–4 % body fat, but consistent enough to
// show the trend when measurements are taken the same way each time.

export type Sex = "male" | "female";

export function navyBodyFat({
  sex,
  height,
  neck,
  navel,
  hips,
}: {
  sex: Sex;
  height: number;
  neck: number;
  navel: number;
  hips?: number | null;
}): number | null {
  if (!(height > 0 && neck > 0 && navel > neck)) return null;
  let bf: number;
  if (sex === "male") {
    bf =
      495 /
        (1.0324 - 0.19077 * Math.log10(navel - neck) + 0.15456 * Math.log10(height)) -
      450;
  } else {
    if (!(hips && hips > 0)) return null;
    bf =
      495 /
        (1.29579 - 0.35004 * Math.log10(navel + hips - neck) + 0.221 * Math.log10(height)) -
      450;
  }
  return bf > 2 && bf < 60 ? Math.round(bf * 10) / 10 : null;
}

export const leanMass = (weight: number, bodyFat: number) =>
  Math.round(weight * (1 - bodyFat / 100) * 10) / 10;
