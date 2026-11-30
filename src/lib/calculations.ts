// Daily targets — what the app suggests a person eats.
//
// Sources (healthy people; illness → the doctor sets the numbers):
// - Protein: US Dietary Reference Intakes (children 0.95 g/kg at 4–13,
//   0.85 at 14–17, adults 0.8, pregnancy 1.1, lactation 1.3); ESPEN for
//   older adults (≥ 1.0–1.2); ≥ 1.2 g/kg to keep muscle while losing weight,
//   more from 50 and 65. Strength training: the top of the ISSN range,
//   2.0 g/kg (maintain and gain), and 2.5 when losing weight (ISSN 2.3–3.1
//   per kg of lean mass ≈ 2.0–2.6 per kg of body weight) — stepping down
//   towards 2.0 on low calories so at least 130 g of carbs remain.
// - Fat: 25–35 % of energy for children 4–18, 20–35 % for adults; at least
//   0.6 g/kg for adults so very low calories don't starve hormones.
// - Fiber: 14 g per 1000 kcal; adults at least 25 g (EFSA).
// - Carbs: what is left; under 130 g a day is flagged (DRI minimum).
// - Salt: adults aim for 5 g (WHO), up to 7 g is fine for people who sweat;
//   children (under 16) scaled down by their energy needs.
// - Calories: adults Mifflin–St Jeor × steps + training; children the IOM
//   EER equations. Losing weight: −20 %, but no faster than ~1 % of body
//   weight a week and never below BMR / 1500 (men) / 1200 (women).
//   Gaining +10 %. Pregnancy +0 / +340 / +452 kcal by trimester.
//   No weight loss for children, in pregnancy or breastfeeding, or when
//   underweight (BMI < 18.5).
//
// Protein is counted per kg of "reference weight": real weight, but for
// adults with BMI above 25 the weight a BMI of 25 would give at this height,
// so protein isn't inflated by body fat.

export type Mode = "cut" | "maintain" | "bulk";
export const MODES: Mode[] = ["cut", "maintain", "bulk"];

export type Sex = "male" | "female";

export type Situation =
  | "none"
  | "pregnant1"
  | "pregnant2"
  | "pregnant3"
  | "lactating"
  | "medical";
export const SITUATIONS: Situation[] = [
  "none",
  "pregnant1",
  "pregnant2",
  "pregnant3",
  "lactating",
  "medical",
];

export const STEP_LEVELS = [
  { factor: 1.2, label: "< 5 000" },
  { factor: 1.3, label: "5 000 – 7 500" },
  { factor: 1.4, label: "7 500 – 10 000" },
  { factor: 1.5, label: "10 000 – 12 500" },
  { factor: 1.6, label: "> 12 500" },
];

export const MIN_AGE = 4;
// The DRI minimum is 130 g of carbs; a few grams short is not worth a warning.
const CARBS_FLAG = 125;
export const SALT_TARGET = 5;
export const SALT_WARN = 7;

export type ProfileInput = {
  sex: Sex | null;
  birth_year: number | null;
  height: number | null;
  weight: number;
  mode: Mode;
  strength: boolean;
  situation: Situation;
  steps_factor: number;
  strength_minutes: number;
  other_minutes: number;
  auto_calories: boolean;
  /** The typed number, used when auto_calories is off. */
  calorie_target: number;
  manual_protein: number | null;
  manual_fat: number | null;
  manual_carbs: number | null;
};

export type Targets = {
  calorie_target: number;
  protein_target: number;
  fat_target: number;
  carb_target: number;
  fiber_target: number;
  salt_min: number;
  salt_max: number;
};

export type GoalBlock = "child" | "pregnancy" | "underweight" | null;

export type Plan = {
  targets: Targets;
  /** Calories from the formulas (null if data is missing). */
  autoCalories: number | null;
  /** Mode actually used (weight loss can be switched off, see GoalBlock). */
  mode: Mode;
  goalBlocked: GoalBlock;
  age: number | null;
  lowCarbs: boolean;
  suggestStrength: boolean;
};

const round1 = (n: number) => Math.round(n * 10) / 10;

export const ageFromBirthYear = (birthYear: number | null, now = new Date()) =>
  birthYear && birthYear > 1900 ? now.getFullYear() - birthYear : null;

export const referenceWeight = (weight: number, height?: number | null, age?: number | null) => {
  if (!height || height <= 0 || (age != null && age < 18)) return weight;
  const m = height / 100;
  return Math.min(weight, 25 * m * m);
};

export const isPregnant = (s: Situation) =>
  s === "pregnant1" || s === "pregnant2" || s === "pregnant3";

/** Weight loss isn't offered for children, in pregnancy/breastfeeding or when underweight. */
export function goalBlock(p: {
  age: number | null;
  situation: Situation;
  weight: number;
  height: number | null;
}): GoalBlock {
  if (p.age != null && p.age < 18) return "child";
  if (isPregnant(p.situation) || p.situation === "lactating") return "pregnancy";
  if (p.height && p.height > 0 && p.weight / (p.height / 100) ** 2 < 18.5) return "underweight";
  return null;
}

export function proteinPerKg(p: {
  age: number | null;
  mode: Mode;
  strength: boolean;
  situation: Situation;
}): number {
  if (isPregnant(p.situation)) return 1.1;
  if (p.situation === "lactating") return 1.3;
  const age = p.age ?? 30;
  if (age < 14) return 0.95;
  if (age < 18) return 0.85;
  if (p.strength) return { cut: 2.5, maintain: 2.0, bulk: 2.0 }[p.mode];
  if (p.mode === "cut") return age >= 65 ? 1.5 : age >= 50 ? 1.4 : 1.2;
  return age >= 65 ? 1.1 : 1.0;
}

const bmrOf = (sex: Sex, age: number, height: number, weight: number) =>
  10 * weight + 6.25 * height - 5 * age + (sex === "male" ? 5 : -161);

// Children's physical-activity coefficients (IOM), from the steps level.
const CHILD_PA: Record<Sex, number[]> = {
  male: [1.0, 1.13, 1.26, 1.26, 1.42],
  female: [1.0, 1.16, 1.31, 1.31, 1.56],
};

/** Calories from the formulas; null when sex, age or height is missing. */
export function autoCalories(p: ProfileInput, mode: Mode, age: number | null): number | null {
  if (!p.sex || age == null || age < MIN_AGE || !p.height || !(p.weight > 0)) return null;
  // Net extra kcal per minute above rest, per kg: strength ≈ 0.06, other sport ≈ 0.09.
  const training =
    (0.06 * p.weight * Math.max(0, p.strength_minutes) +
      0.09 * p.weight * Math.max(0, p.other_minutes)) /
    7;

  if (age < 18) {
    const level = Math.max(0, STEP_LEVELS.findIndex((l) => l.factor >= p.steps_factor - 0.001));
    const pa = CHILD_PA[p.sex][level];
    const h = p.height / 100;
    const growth = age < 9 ? 20 : 25;
    const eer =
      p.sex === "male"
        ? 88.5 - 61.9 * age + pa * (26.7 * p.weight + 903 * h) + growth
        : 135.3 - 30.8 * age + pa * (10 * p.weight + 934 * h) + growth;
    return Math.round((eer + training) / 50) * 50;
  }

  const bmr = bmrOf(p.sex, age, p.height, p.weight);
  const tdee = bmr * Math.min(1.9, p.steps_factor) + training;

  let kcal = tdee;
  if (mode === "cut") {
    // −20 %, but no more than ~1 % of body weight a week (7700 kcal per kg of fat).
    kcal = tdee - Math.min(0.2 * tdee, (0.01 * p.weight * 7700) / 7);
    kcal = Math.max(kcal, bmr, p.sex === "male" ? 1500 : 1200);
  } else if (mode === "bulk") {
    kcal = tdee * 1.1;
  }
  if (p.situation === "pregnant2") kcal += 340;
  if (p.situation === "pregnant3") kcal += 452;
  return Math.round(kcal / 50) * 50;
}

export function planFor(p: ProfileInput, now = new Date()): Plan {
  const age = ageFromBirthYear(p.birth_year, now);
  const blocked = goalBlock({ age, situation: p.situation, weight: p.weight, height: p.height });
  const mode: Mode = blocked && p.mode === "cut" ? "maintain" : MODES.includes(p.mode) ? p.mode : "maintain";
  const autoBase = autoCalories(p, mode, age);
  const child = age != null && age < 18;

  if (p.situation === "medical") {
    const calories = Math.round(p.calorie_target || 0);
    return {
      targets: {
        calorie_target: calories,
        protein_target: round1(p.manual_protein ?? 0),
        fat_target: round1(p.manual_fat ?? 0),
        carb_target: round1(p.manual_carbs ?? 0),
        fiber_target: round1((14 * calories) / 1000),
        salt_min: SALT_TARGET,
        salt_max: SALT_WARN,
      },
      autoCalories: autoBase,
      mode,
      goalBlocked: null,
      age,
      lowCarbs: false,
      suggestStrength: false,
    };
  }

  const ref = referenceWeight(p.weight, p.height, age);
  const fatShare = child || p.situation !== "none" || mode === "maintain" ? 0.3 : 0.25;
  const basePerKg = proteinPerKg({ age, mode, strength: p.strength, situation: p.situation });

  const macros = (calories: number) => {
    const fat = Math.max((calories * fatShare) / 9, child ? 0 : 0.6 * ref);
    const fiber = Math.max((14 * calories) / 1000, child ? 0 : 25);
    let protein = basePerKg * ref;
    // Losing weight on low calories: if at least 130 g of carbs don't fit,
    // protein steps down — with strength training to no less than 2.0 g/kg,
    // without it to no less than 1.2 g/kg (the level that still protects muscle).
    if (mode === "cut" && !child && p.situation === "none") {
      const roomForProtein = (calories - fat * 9 - fiber * 2 - 130 * 4) / 4;
      const floor = (p.strength ? 2.0 : 1.2) * ref;
      protein = Math.max(Math.min(protein, roomForProtein), Math.min(floor, protein));
    }
    const carbs = Math.max(0, (calories - protein * 4 - fat * 9 - fiber * 2) / 4);
    return { fat, fiber, protein, carbs };
  };

  // Automatic calories on a cut: if carbs still don't reach 130 g, the
  // deficit gets a little gentler — but stays at least 10 % of maintenance,
  // so weight loss doesn't stall. Below that, the carbs minimum gives way.
  let auto = autoBase;
  if (auto && mode === "cut") {
    const maintenance = autoCalories(p, "maintain", age) ?? auto;
    const ceiling = Math.floor((maintenance * 0.9) / 50) * 50;
    while (auto + 50 <= ceiling && macros(auto).carbs < CARBS_FLAG) auto += 50;
  }

  const calories = p.auto_calories && auto ? auto : Math.round(p.calorie_target || auto || 0);
  const { fat, fiber, protein, carbs } = macros(calories);

  const childSalt = age != null && age < 16;
  const salt = childSalt ? round1(SALT_TARGET * Math.min(1, calories / 2000)) : null;

  return {
    targets: {
      calorie_target: calories,
      protein_target: round1(protein),
      fat_target: round1(fat),
      carb_target: round1(carbs),
      fiber_target: round1(fiber),
      salt_min: salt ?? SALT_TARGET,
      salt_max: salt ?? SALT_WARN,
    },
    autoCalories: auto,
    mode,
    goalBlocked: blocked,
    age,
    // Only when the person typed the calories themselves.
    lowCarbs: !(p.auto_calories && auto) && calories > 0 && carbs < CARBS_FLAG,
    suggestStrength: mode === "cut" && !p.strength && !child,
  };
}

/** Build the plan input from a profiles row (old rows lack the new columns). */
export function profileInput(row: Record<string, unknown>): ProfileInput {
  const n = (v: unknown) => (v === null || v === undefined || v === "" ? null : Number(v));
  const mode = row.mode as Mode;
  const situation = row.situation as Situation;
  return {
    sex: row.sex === "male" || row.sex === "female" ? row.sex : null,
    birth_year: n(row.birth_year),
    height: n(row.height),
    weight: Number(row.weight),
    mode: MODES.includes(mode) ? mode : "maintain",
    strength: Boolean(row.strength),
    situation: SITUATIONS.includes(situation) ? situation : "none",
    steps_factor: n(row.steps_factor) ?? 1.3,
    strength_minutes: n(row.strength_minutes) ?? 0,
    other_minutes: n(row.other_minutes) ?? 0,
    auto_calories: Boolean(row.auto_calories),
    calorie_target: Number(row.calorie_target) || 0,
    manual_protein: n(row.manual_protein),
    manual_fat: n(row.manual_fat),
    manual_carbs: n(row.manual_carbs),
  };
}

export const targetsForProfile = (row: Record<string, unknown>) =>
  planFor(profileInput(row)).targets;

// ---- Body composition estimate (US Navy circumference method) ----
//
// Men: neck + belly at the navel + height. Women: also hips (widest point of
// the glutes). Accurate to roughly ±3–4 % body fat, but consistent enough to
// show the trend when measurements are taken the same way each time.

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
