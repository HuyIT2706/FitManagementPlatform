import type { GeneratedMealPlanItem, GeneratedMealSession } from '@repo/types';

export type MealKey =
  | 'breakfast'
  | 'morningSnack'
  | 'lunch'
  | 'afternoonSnack'
  | 'dinner'
  | 'snack';

export interface PoolFoodItem {
  id: string;
  name: string;
  caloriesPer100g: number;
  proteinPer100g: number;
  carbsPer100g: number;
  fatPer100g: number;
  category?: string | null;
  imageUrl?: string | null;
  minGrams?: number;
  maxGrams?: number;
  fixedGrams?: number;
}

export interface NormalizedCatalogFood extends PoolFoodItem {
  normalizedName: string;
  hasSkin: boolean;
}

export interface PartitionedFoodPools {
  foodMap: Map<string, PoolFoodItem>;
  effectiveMProtPool: PoolFoodItem[];
  effectiveBProtPool: PoolFoodItem[];
  effectiveLCarbPool: PoolFoodItem[];
  effectiveDCarbPool: PoolFoodItem[];
  effectiveBCarbPool: PoolFoodItem[];
  effectiveVegPool: PoolFoodItem[];
  effectiveFruitPool: PoolFoodItem[];
  sDairyPool: PoolFoodItem[];
  sNutPool: PoolFoodItem[];
  dbHealthyOil: PoolFoodItem;
  dbDinnerOil: PoolFoodItem;
}

const NUT_ALLERGENS = [
  'lac',
  'dau phong',
  'dau phung',
  'bo dau phong',
  'dau lac',
  'hat lac',
  'dau dau phong',
  'hanh nhan',
  'hat dieu',
  'oc cho',
  'mac ca',
  'hat de',
  'cac loai hat',
  'hat dinh duong',
];

const SEAFOOD_ALLERGENS = [
  'tom',
  'cua',
  'ca',
  'muc',
  'ngheu',
  'so',
  'oc',
  'hau',
  'bach tuoc',
  'basa',
  'hoi',
  'thu',
  'loc',
  'ro',
  'ngu',
  'luon',
  'hai san',
  'tep',
  'ghe',
];

const MILK_ALLERGENS = [
  'sua',
  'pho mai',
  'pho mat',
  'cheese',
  'sua chua',
  'vang sua',
  'whey',
  'lactose',
];

const DIABETES_EXCLUSIONS = [
  'duong',
  'ngot',
  'che',
  'banh',
  'keo',
  'sua dac',
  'nuoc ngot',
  'sting',
  'coca',
  'pepsi',
  'siro',
  'kem',
];

const HYPERTENSION_EXCLUSIONS = [
  'ca muoi',
  'dua muoi',
  'mam',
  'kho quet',
  'xuc xich',
  'thit xong khoi',
  'do hop',
];

const STOMACH_EXCLUSIONS = [
  'ot',
  'tieu',
  'cay',
  'giam',
  'chanh',
  'ca phe',
  'ruou',
  'bia',
];

export const ALLERGY_SYNONYMS: Record<string, string[]> = {
  peanut: NUT_ALLERGENS,
  'dau phong': NUT_ALLERGENS,
  lac: NUT_ALLERGENS,
  hat: NUT_ALLERGENS,
  nuts: NUT_ALLERGENS,
  seafood: SEAFOOD_ALLERGENS,
  'hai san': SEAFOOD_ALLERGENS,
  tom: ['tom', 'tep'],
  cua: ['cua', 'ghe'],
  ca: ['ca', 'basa', 'hoi', 'thu', 'loc', 'ro', 'ngu', 'luon'],
  muc: ['muc', 'bach tuoc'],
  milk: MILK_ALLERGENS,
  sua: MILK_ALLERGENS,
  egg: ['trung', 'hot ga', 'hot vit'],
  trung: ['trung', 'hot ga', 'hot vit'],
  'dau nanh': ['dau nanh', 'dau phu', 'dau hu', 'tau hu', 'soy'],
  soy: ['dau nanh', 'dau phu', 'dau hu', 'tau hu', 'soy'],
  gout: [
    'long',
    'gan',
    'tim',
    'cat',
    'noi tang',
    'thit bo',
    'nam bo',
    'than bo',
    'bap bo',
  ],
  'thit bo': ['bo', 'be', 'nam bo', 'than bo', 'bap bo'],
  'thit heo': [
    'heo',
    'lon',
    'ba chi',
    'suon non',
    'gio heo',
    'cha lua',
    'gio lua',
  ],
  diabetes: DIABETES_EXCLUSIONS,
  'tieu duong': DIABETES_EXCLUSIONS,
  blood_pressure: HYPERTENSION_EXCLUSIONS,
  'huyet ap': HYPERTENSION_EXCLUSIONS,
  stomach: STOMACH_EXCLUSIONS,
  'da day': STOMACH_EXCLUSIONS,
};

export const MEAL_MACRO_WEIGHTS = {
  cal: {
    breakfast: 0.85,
    morningSnack: 0.35,
    lunch: 1.35,
    afternoonSnack: 0.35,
    dinner: 1.15,
    snack: 0.35,
  } as Record<MealKey, number>,
  prot: {
    breakfast: 0.7,
    morningSnack: 0.2,
    lunch: 1.5,
    afternoonSnack: 0.2,
    dinner: 1.4,
    snack: 0.2,
  } as Record<MealKey, number>,
  carb: {
    breakfast: 0.85,
    morningSnack: 0.35,
    lunch: 1.35,
    afternoonSnack: 0.35,
    dinner: 1.15,
    snack: 0.35,
  } as Record<MealKey, number>,
  fat: {
    breakfast: 0.85,
    morningSnack: 0.25,
    lunch: 1.35,
    afternoonSnack: 0.45,
    dinner: 1.25,
    snack: 0.35,
  } as Record<MealKey, number>,
};

/**
 * Strips Vietnamese diacritics and normalizes to lowercase trimmed text.
 */
export function removeTones(str: string): string {
  return (str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .trim();
}

/**
 * Checks whether a normalized food name represents skin-on meat or poultry.
 */
export function hasSkinNormalized(normalizedName: string): boolean {
  return (
    normalizedName.includes('co da') ||
    normalizedName.includes('da ga') ||
    normalizedName.includes('da heo') ||
    normalizedName.includes('da vit') ||
    normalizedName.includes('nguyen da') ||
    normalizedName.includes('kem da') ||
    normalizedName.includes('bi heo') ||
    normalizedName.includes('bi lon')
  );
}

/**
 * Precomputes normalized name and skin flag once per cached catalog entry.
 */
export function normalizeCatalogFood(
  food: PoolFoodItem,
): NormalizedCatalogFood {
  const normalizedName = removeTones(food.name);
  return {
    ...food,
    normalizedName,
    hasSkin: hasSkinNormalized(normalizedName),
  };
}

/**
 * Resolves allergy keywords and dietary preference exclusions for meal filtering.
 */
export function resolveDietarySafetyRules(
  rawAllergies: string[],
  preferences: string[],
): { bannedArr: string[]; isVegan: boolean } {
  const bannedKeywords = new Set<string>();

  for (const item of rawAllergies) {
    const norm = removeTones(item);
    if (
      !norm ||
      norm === 'none' ||
      norm === 'healthy' ||
      norm === 'parq_attention'
    ) {
      continue;
    }
    let matchedSynonym = false;
    for (const [key, syns] of Object.entries(ALLERGY_SYNONYMS)) {
      if (norm.includes(key) || key.includes(norm)) {
        syns.forEach((s) => bannedKeywords.add(s));
        matchedSynonym = true;
      }
    }
    if (!matchedSynonym) {
      bannedKeywords.add(norm);
    }
  }

  const isVegan = preferences.some((p) => {
    const np = removeTones(p);
    return (
      np.includes('chay') || np.includes('vegan') || np.includes('vegetarian')
    );
  });

  const isNoPork = preferences.some((p) => {
    const np = removeTones(p);
    return (
      np.includes('khong an thit heo') ||
      np.includes('no_pork') ||
      np.includes('halal')
    );
  });

  const isNoBeef = preferences.some((p) => {
    const np = removeTones(p);
    return np.includes('khong an thit bo') || np.includes('no_beef');
  });

  if (isVegan) {
    [
      'thit',
      'ga',
      'bo',
      'heo',
      'lon',
      'vit',
      'tom',
      'cua',
      'ca',
      'muc',
      'cha lua',
      'gio lua',
      'hai san',
    ].forEach((s) => bannedKeywords.add(s));
  }
  if (isNoPork) {
    [
      'heo',
      'lon',
      'ba chi',
      'suon non',
      'gio heo',
      'cha lua',
      'gio lua',
    ].forEach((s) => bannedKeywords.add(s));
  }
  if (isNoBeef) {
    ['bo', 'be', 'nam bo', 'than bo', 'bap bo'].forEach((s) =>
      bannedKeywords.add(s),
    );
  }

  return {
    bannedArr: Array.from(bannedKeywords),
    isVegan,
  };
}

/**
 * Partitions the cached catalog into filtered meal-slot pools in a single linear pass.
 */
export function partitionMealPlannerPools(
  catalogFoods: NormalizedCatalogFood[],
  bannedArr: string[],
  options: { isGainingWeight: boolean; isVegan: boolean; isFewMeals: boolean },
): PartitionedFoodPools {
  const { isGainingWeight, isVegan, isFewMeals } = options;

  const foodMap = new Map<string, PoolFoodItem>();
  const safeProteinFallback: PoolFoodItem[] = [];
  const safeCarbFallback: PoolFoodItem[] = [];
  const safeVegFallback: PoolFoodItem[] = [];
  const safeFruitFallback: PoolFoodItem[] = [];
  const bProtPool: PoolFoodItem[] = [];
  const bCarbPool: PoolFoodItem[] = [];
  const lCarbPool: PoolFoodItem[] = [];
  const dCarbPool: PoolFoodItem[] = [];
  const mProtPool: PoolFoodItem[] = [];
  const vegPool: PoolFoodItem[] = [];
  const sFruitPool: PoolFoodItem[] = [];
  const sDairyPool: PoolFoodItem[] = [];
  const safeOils: PoolFoodItem[] = [];
  const sNutPool: PoolFoodItem[] = [];
  let oliveOilFood: PoolFoodItem | undefined;

  for (const f of catalogFoods) {
    const baseFood: PoolFoodItem = {
      id: f.id,
      name: f.name,
      caloriesPer100g: f.caloriesPer100g,
      proteinPer100g: f.proteinPer100g,
      carbsPer100g: f.carbsPer100g,
      fatPer100g: f.fatPer100g,
      category: f.category,
      imageUrl: f.imageUrl,
    };
    foodMap.set(f.id, baseFood);

    const n = f.normalizedName;
    if (bannedArr.some((b) => n.includes(b))) {
      continue;
    }

    if (f.proteinPer100g >= 12) {
      safeProteinFallback.push({ ...baseFood, minGrams: 100, maxGrams: 250 });
    }
    if (f.carbsPer100g >= 20) {
      safeCarbFallback.push({ ...baseFood, minGrams: 100, maxGrams: 300 });
    }
    if (f.caloriesPer100g < 50 && f.carbsPer100g < 10) {
      safeVegFallback.push({ ...baseFood, fixedGrams: 150 });
    }
    if (f.caloriesPer100g < 100 && f.carbsPer100g > 10) {
      safeFruitFallback.push({ ...baseFood, fixedGrams: 100 });
    }

    // 1. Breakfast Protein: eggs, Greek yogurt, light meats
    if (
      f.proteinPer100g >= 10 &&
      (isGainingWeight || (!n.includes('chien') && !n.includes('ran'))) &&
      (n.includes('trung ga ta luoc') ||
        n.includes('trung ga op la') ||
        n.includes('trung ga chien/ran') ||
        n.includes('sua chua hy lap')) &&
      !n.includes('kem') &&
      !n.includes('pho mai')
    ) {
      bProtPool.push({
        ...baseFood,
        minGrams: 50,
        maxGrams: f.name.toLowerCase().includes('trung') ? 100 : 150,
      });
    }

    // 2. Breakfast Carbs: oats, sweet potato, rye bread, sweet corn
    if (
      (n.includes('banh mi den') ||
        n.includes('banh mi sandwich') ||
        (n.includes('yen mach') && n.includes('ngam')) ||
        n.includes('bap ngot luoc') ||
        n.includes('ngo ngot luoc') ||
        (n.includes('khoai lang') &&
          (n.includes('hap') || n.includes('luoc')) &&
          !n.includes('banh'))) &&
      !n.includes('kem') &&
      !n.includes('starbucks') &&
      !n.includes('chien')
    ) {
      bCarbPool.push({ ...baseFood, minGrams: 50, maxGrams: 150 });
    }

    // 3. Lunch Carbs: white rice, brown rice, fresh noodles
    if (
      ((n.includes('com trang') &&
        (n.includes('no') || n.includes('deo') || n.includes('dinh'))) ||
        (n.includes('com gao lut') &&
          !n.includes('nhao') &&
          !n.includes('kho')) ||
        (n.includes('bun tuoi') && !n.includes('kho'))) &&
      !n.includes('nam') &&
      !n.includes('chay') &&
      !n.includes('sot')
    ) {
      lCarbPool.push({ ...baseFood, minGrams: 100, maxGrams: 300 });
    }

    // 4. Dinner Carbs: brown rice, white rice, steamed sweet potato
    if (
      ((n.includes('com gao lut') && !n.includes('nhao')) ||
        (n.includes('com trang') &&
          (n.includes('no') || n.includes('deo') || n.includes('dinh'))) ||
        (n.includes('khoai lang') &&
          (n.includes('hap') || n.includes('luoc')) &&
          !n.includes('banh'))) &&
      !n.includes('chay') &&
      !n.includes('sot')
    ) {
      dCarbPool.push({
        ...baseFood,
        minGrams: 100,
        maxGrams: f.name.toLowerCase().includes('khoai') ? 200 : 300,
      });
    }

    // 5. Main Protein (Lunch & Dinner)
    const isVeganTofu =
      isVegan &&
      (n.includes('dau phu') || n.includes('dau hu')) &&
      !n.includes('chien') &&
      !n.includes('ran');
    const isMainProteinMatch =
      f.proteinPer100g >= 18 &&
      (isGainingWeight || !f.hasSkin) &&
      (n.includes('uc ga song bo da') ||
        (isGainingWeight && n.includes('uc ga song co da')) ||
        n.includes('uc ga xao') ||
        n.includes('uc ga luoc') ||
        (n.includes('bap bo') && (n.includes('luoc') || n.includes('song'))) ||
        (n.includes('thit bo mong') && n.includes('nac')) ||
        (n.includes('than heo') && n.includes('nac')) ||
        (n.includes('tom') &&
          (n.includes('xao') || n.includes('luoc') || n.includes('hap'))) ||
        (n.includes('ca hoi') &&
          f.caloriesPer100g < 250 &&
          !n.includes('com nam'))) &&
      !n.includes('muoi') &&
      !n.includes('nuoc dung') &&
      !n.includes('lau') &&
      !n.includes('nem') &&
      !n.includes('kfc') &&
      !n.includes('tam bot') &&
      !n.includes('chien gion');

    if (isVeganTofu || isMainProteinMatch) {
      mProtPool.push({
        ...baseFood,
        minGrams: 100,
        maxGrams: isFewMeals ? 350 : 300,
      });
    }

    // 6. Vegetables
    if (
      ((n.includes('sup lo') && n.includes('luoc')) ||
        (n.includes('bong cai') && n.includes('luoc')) ||
        n.includes('bap cai luoc') ||
        n.includes('rau cai thia') ||
        n.includes('rau muong luoc') ||
        (n.includes('dua chuot') && n.includes('tuoi')) ||
        n.includes('bi dao luoc')) &&
      !n.includes('thit') &&
      !n.includes('xao') &&
      f.caloriesPer100g < 50
    ) {
      vegPool.push(baseFood);
    }

    // 7. Snack Fruits
    if (
      ((n.includes('qua tao do') && n.includes('tuoi')) ||
        (n.includes('qua tao xanh') && n.includes('tuoi')) ||
        (n.includes('chuoi tieu') &&
          n.includes('chin') &&
          !n.includes('banh') &&
          !n.includes('chien')) ||
        (n.includes('qua oi') && n.includes('tuoi')) ||
        (n.includes('dua hau') && n.includes('tuoi'))) &&
      !n.includes('sua chua') &&
      !n.includes('nuoc ep') &&
      !n.includes('kem')
    ) {
      sFruitPool.push({ ...baseFood, fixedGrams: 100 });
    }

    // 8. Snack Dairy
    if (
      (n.includes('sua chua khong duong') || n.includes('sua chua it duong')) &&
      !n.includes('nuoc uong') &&
      !n.includes('dam da')
    ) {
      sDairyPool.push({ ...baseFood, fixedGrams: 100 });
    }

    // 9. Healthy Oils
    if (
      !oliveOilFood &&
      (n.includes('oliu') || n.includes('olive') || n.includes('o liu')) &&
      f.caloriesPer100g > 800
    ) {
      oliveOilFood = baseFood;
    }
    if (n.includes('dau') && f.caloriesPer100g > 700) {
      safeOils.push(baseFood);
    }

    // 10. Snack Nuts
    if (
      f.caloriesPer100g >= 250 &&
      (n.includes('hanh nhan') ||
        n.includes('hat dieu') ||
        n.includes('dau phong') ||
        n.includes('hat lac')) &&
      (n.includes('kho') ||
        n.includes('rang') ||
        n.includes('nguyen') ||
        n.includes('luoc') ||
        n.includes('tuoi')) &&
      !n.includes('socola') &&
      !n.includes('chocolate') &&
      !n.includes('tiramisu') &&
      !n.includes('sua') &&
      !n.includes('banh') &&
      !n.includes('luong kho') &&
      !n.includes('phindi') &&
      !n.includes('highlands') &&
      !n.includes('starbucks') &&
      !n.includes('ca phe') &&
      !n.includes('tra ') &&
      !n.includes('keo') &&
      !n.includes('xoi') &&
      !n.includes('che') &&
      !n.includes('kem')
    ) {
      sNutPool.push({ ...baseFood, fixedGrams: 25 });
    }
  }

  const dbHealthyOil: PoolFoodItem = oliveOilFood ||
    safeOils[0] || {
      id: 'safe-olive-oil',
      name: 'Dầu ô liu (Olive oil)',
      caloriesPer100g: 884,
      proteinPer100g: 0,
      carbsPer100g: 0,
      fatPer100g: 100,
      category: 'HEALTHY_FAT',
    };
  const dbDinnerOil: PoolFoodItem = oliveOilFood || dbHealthyOil;

  foodMap.set(dbHealthyOil.id, dbHealthyOil);
  foodMap.set(dbDinnerOil.id, dbDinnerOil);

  const effectiveMProtPool =
    mProtPool.length > 0 ? mProtPool : safeProteinFallback;
  const effectiveBProtPool =
    bProtPool.length > 0 ? bProtPool : effectiveMProtPool;
  const effectiveLCarbPool =
    lCarbPool.length > 0 ? lCarbPool : safeCarbFallback;
  const effectiveDCarbPool =
    dCarbPool.length > 0 ? dCarbPool : effectiveLCarbPool;
  const effectiveBCarbPool =
    bCarbPool.length > 0 ? bCarbPool : effectiveLCarbPool;
  const effectiveVegPool = vegPool.length > 0 ? vegPool : safeVegFallback;
  const effectiveFruitPool =
    sFruitPool.length > 0 ? sFruitPool : safeFruitFallback;

  return {
    foodMap,
    effectiveMProtPool,
    effectiveBProtPool,
    effectiveLCarbPool,
    effectiveDCarbPool,
    effectiveBCarbPool,
    effectiveVegPool,
    effectiveFruitPool,
    sDairyPool,
    sNutPool,
    dbHealthyOil,
    dbDinnerOil,
  };
}

export function pickFood(
  pool: PoolFoodItem[],
  excludedIds: Set<string> = new Set(),
  preferredKeyword: string | null = null,
  fallbackPool: PoolFoodItem[] = [],
): PoolFoodItem {
  let candidates = pool.filter((p) => !excludedIds.has(p.id));
  if (
    preferredKeyword &&
    candidates.some((c) => removeTones(c.name).includes(preferredKeyword))
  ) {
    candidates = candidates.filter((c) =>
      removeTones(c.name).includes(preferredKeyword),
    );
  }
  if (candidates.length > 0) {
    return candidates[Math.floor(Math.random() * candidates.length)];
  }
  if (pool.length > 0) {
    return pool[Math.floor(Math.random() * pool.length)];
  }
  if (fallbackPool && fallbackPool.length > 0) {
    const fallbackCandidates = fallbackPool.filter(
      (p) => !excludedIds.has(p.id),
    );
    return (
      fallbackCandidates[
        Math.floor(Math.random() * fallbackCandidates.length)
      ] || fallbackPool[0]
    );
  }
  return {
    id: 'safe-fallback-item',
    name: 'Thực phẩm dinh dưỡng tiêu chuẩn',
    caloriesPer100g: 120,
    proteinPer100g: 10,
    carbsPer100g: 15,
    fatPer100g: 2,
    category: 'FITNESS_STAPLE',
  };
}

export function createPlanItem(
  food: PoolFoodItem,
  weightGrams: number,
): GeneratedMealPlanItem {
  const w = Math.round(weightGrams);
  return {
    foodId: food.id,
    foodName: food.name,
    weightInGrams: w,
    calories: Math.round((food.caloriesPer100g * w) / 100),
    protein: Math.round(((food.proteinPer100g * w) / 100) * 10) / 10,
    carbs: Math.round(((food.carbsPer100g * w) / 100) * 10) / 10,
    fat: Math.round(((food.fatPer100g * w) / 100) * 10) / 10,
    category: food.category || 'FITNESS_STAPLE',
    imageUrl: food.imageUrl,
  };
}

export function calcHealthyOilGrams(
  targetMealFat: number,
  baseFatEstimate: number,
): number {
  const needed = targetMealFat - baseFatEstimate;
  if (needed <= 1) return 0;
  if (needed <= 4) return 3;
  if (needed <= 8) return 5;
  return Math.min(10, Math.round(needed));
}

export function solveDiscreteMeal(
  targetCal: number,
  targetProt: number,
  targetCarb: number,
  targetFat: number,
  protFood: PoolFoodItem,
  carbFood: PoolFoodItem,
  extraItems: GeneratedMealPlanItem[] = [],
  options: { isFewMeals: boolean; isGainingWeight: boolean },
): GeneratedMealPlanItem[] {
  let bestP = protFood.minGrams || 100;
  let bestC = carbFood.minGrams || 100;
  let minError = Infinity;

  const extraCal = extraItems.reduce((acc, it) => acc + it.calories, 0);
  const extraProt = extraItems.reduce((acc, it) => acc + it.protein, 0);
  const extraCarb = extraItems.reduce((acc, it) => acc + it.carbs, 0);
  const extraFat = extraItems.reduce((acc, it) => acc + it.fat, 0);

  const minP = protFood.minGrams || 50;
  const maxP = protFood.maxGrams || 250;
  const minC = carbFood.minGrams || 50;
  const maxC =
    options.isFewMeals || options.isGainingWeight
      ? Math.max(carbFood.maxGrams || 300, 350)
      : Math.min(carbFood.maxGrams || 300, 250);

  for (let pG = minP; pG <= maxP; pG += 25) {
    for (let cG = minC; cG <= maxC; cG += 25) {
      const totalCal =
        extraCal +
        (protFood.caloriesPer100g * pG) / 100 +
        (carbFood.caloriesPer100g * cG) / 100;
      const totalProt =
        extraProt +
        (protFood.proteinPer100g * pG) / 100 +
        (carbFood.proteinPer100g * cG) / 100;
      const totalCarb =
        extraCarb +
        (protFood.carbsPer100g * pG) / 100 +
        (carbFood.carbsPer100g * cG) / 100;
      const totalFat =
        extraFat +
        (protFood.fatPer100g * pG) / 100 +
        (carbFood.fatPer100g * cG) / 100;

      const calErr = Math.abs(totalCal - targetCal);
      const protErr = Math.abs(totalProt - targetProt) * 8;
      const carbErr = Math.abs(totalCarb - targetCarb) * 5;
      const fatErr = Math.abs(totalFat - targetFat) * 6;

      const protUnderPenalty =
        totalProt < targetProt - 2 ? (targetProt - totalProt) * 12 : 0;
      const carbOverPenalty =
        totalCarb > targetCarb + 2 ? (totalCarb - targetCarb) * 14 : 0;
      const fatOverPenalty =
        totalFat > targetFat + 1.5 ? (totalFat - targetFat) * 16 : 0;

      const combinedScore =
        calErr * 1.0 +
        protErr +
        carbErr +
        fatErr +
        protUnderPenalty +
        carbOverPenalty +
        fatOverPenalty;

      if (combinedScore < minError) {
        minError = combinedScore;
        bestP = pG;
        bestC = cG;
      }
    }
  }

  return [
    createPlanItem(protFood, bestP),
    createPlanItem(carbFood, bestC),
    ...extraItems,
  ];
}

export function formatItemsToText(items: GeneratedMealPlanItem[]): string {
  return items
    .map(
      (it) =>
        `(+) ${it.weightInGrams}g ${it.foodName} (${it.calories} kcal, ${it.protein}g P, ${it.carbs}g C, ${it.fat}g F)`,
    )
    .join('\n');
}

export function buildMealSession(
  mealKey: MealKey,
  mealName: string,
  items: GeneratedMealPlanItem[],
): GeneratedMealSession {
  const totalCalories = items.reduce((acc, it) => acc + it.calories, 0);
  const totalProtein =
    Math.round(items.reduce((acc, it) => acc + it.protein, 0) * 10) / 10;
  const totalCarbs =
    Math.round(items.reduce((acc, it) => acc + it.carbs, 0) * 10) / 10;
  const totalFat =
    Math.round(items.reduce((acc, it) => acc + it.fat, 0) * 10) / 10;

  return {
    mealKey,
    mealName,
    formattedText: formatItemsToText(items),
    items,
    totalCalories,
    totalProtein,
    totalCarbs,
    totalFat,
  };
}

function applyItemWeightUpdate(
  item: GeneratedMealPlanItem,
  food: PoolFoodItem,
  newWeight: number,
): void {
  const updated = createPlanItem(food, newWeight);
  item.weightInGrams = updated.weightInGrams;
  item.calories = updated.calories;
  item.protein = updated.protein;
  item.carbs = updated.carbs;
  item.fat = updated.fat;
}

/**
 * Applies post-solver macro balancing for carbs, protein, and fat across sessions.
 */
export function rebalanceMealPlanMacros(
  meals: GeneratedMealSession[],
  foodMap: Map<string, PoolFoodItem>,
  targets: { targetProtein: number; targetCarbs: number; targetFat: number },
  oils: { dbHealthyOil: PoolFoodItem; dbDinnerOil: PoolFoodItem },
): void {
  const { targetProtein, targetCarbs, targetFat } = targets;
  const { dbHealthyOil, dbDinnerOil } = oils;
  const allMealItems = meals.flatMap((m) => m.items);

  // 1. Balance Carbs (target 95%, tolerance 93% - 96%)
  let curCarbs =
    Math.round(allMealItems.reduce((acc, it) => acc + it.carbs, 0) * 10) / 10;
  const maxCarbThreshold = targetCarbs * 0.96;
  if (curCarbs > maxCarbThreshold) {
    for (const item of allMealItems) {
      if (curCarbs <= maxCarbThreshold) break;
      const food = foodMap.get(item.foodId);
      if (!food || food.carbsPer100g < 20) continue;

      while (
        item.weightInGrams > (food.minGrams || 75) &&
        curCarbs > maxCarbThreshold
      ) {
        const prevC = item.carbs;
        applyItemWeightUpdate(item, food, item.weightInGrams - 25);
        curCarbs -= prevC - item.carbs;
      }
    }
  } else if (curCarbs < targetCarbs * 0.93) {
    for (const item of allMealItems) {
      if (curCarbs >= targetCarbs * 0.94) break;
      const food = foodMap.get(item.foodId);
      if (!food || food.carbsPer100g < 20) continue;

      while (item.weightInGrams < 300 && curCarbs < targetCarbs * 0.94) {
        const prevC = item.carbs;
        applyItemWeightUpdate(item, food, item.weightInGrams + 25);
        curCarbs += item.carbs - prevC;
      }
    }
  }

  // 2. Top up Protein (target >= 98.5%)
  let curProt =
    Math.round(allMealItems.reduce((acc, it) => acc + it.protein, 0) * 10) / 10;
  const minProtThreshold = targetProtein * 0.985;
  if (curProt < minProtThreshold) {
    for (const item of allMealItems) {
      if (curProt >= minProtThreshold) break;
      const food = foodMap.get(item.foodId);
      if (!food || food.proteinPer100g < 18) continue;

      while (item.weightInGrams < 325 && curProt < minProtThreshold) {
        const prevP = item.protein;
        applyItemWeightUpdate(item, food, item.weightInGrams + 25);
        curProt += item.protein - prevP;
      }
    }
  }

  // 3. Balance Fat (target 90%, max tolerance 91%)
  let curFat =
    Math.round(allMealItems.reduce((acc, it) => acc + it.fat, 0) * 10) / 10;
  const targetFatGoal = targetFat * 0.9;
  const maxFatThreshold = targetFat * 0.91;

  if (curFat > maxFatThreshold) {
    // Step 3.1: Remove added cooking oils
    for (const session of meals) {
      if (curFat <= maxFatThreshold) break;
      const oilIdx = session.items.findIndex(
        (it) =>
          it.foodId === dbHealthyOil.id ||
          it.foodId === dbDinnerOil.id ||
          (foodMap.get(it.foodId)?.fatPer100g || 0) >= 50,
      );
      if (oilIdx !== -1) {
        const oilItem = session.items[oilIdx];
        curFat -= oilItem.fat;
        session.items.splice(oilIdx, 1);
      }
    }

    // Step 3.2: Reduce snack nuts
    if (curFat > maxFatThreshold) {
      for (const session of meals) {
        if (curFat <= maxFatThreshold) break;
        for (let i = session.items.length - 1; i >= 0; i--) {
          if (curFat <= maxFatThreshold) break;
          const item = session.items[i];
          const food = foodMap.get(item.foodId);
          if (!food) continue;

          if (food.fatPer100g > 30) {
            if (curFat - item.fat >= targetFatGoal - 6) {
              curFat -= item.fat;
              session.items.splice(i, 1);
            } else if (item.weightInGrams > 10) {
              const prevF = item.fat;
              applyItemWeightUpdate(
                item,
                food,
                Math.max(10, item.weightInGrams - 15),
              );
              curFat -= prevF - item.fat;
            }
          }
        }
      }
    }

    // Step 3.3: Reduce breakfast egg portions if over 100g
    if (curFat > maxFatThreshold) {
      for (const session of meals) {
        if (curFat <= maxFatThreshold) break;
        for (const item of session.items) {
          if (curFat <= maxFatThreshold) break;
          const food = foodMap.get(item.foodId);
          if (!food) continue;
          if (
            food.fatPer100g >= 10 &&
            food.fatPer100g < 30 &&
            item.weightInGrams > 100
          ) {
            const prevF = item.fat;
            applyItemWeightUpdate(
              item,
              food,
              Math.max(100, item.weightInGrams - 50),
            );
            curFat -= prevF - item.fat;
          }
        }
      }
    }
  }

  // Top up healthy oil if fat is below 90% target
  if (curFat < targetFatGoal - 2) {
    const remainingMealItems = meals.flatMap((m) => m.items);
    for (const item of remainingMealItems) {
      if (curFat >= targetFatGoal - 1) break;
      const food = foodMap.get(item.foodId);
      if (!food || food.fatPer100g < 50) continue;

      while (item.weightInGrams < 20 && curFat < targetFatGoal - 1) {
        const prevF = item.fat;
        applyItemWeightUpdate(item, food, item.weightInGrams + 2);
        curFat += item.fat - prevF;
      }
    }
  }

  for (const session of meals) {
    session.totalCalories = session.items.reduce(
      (acc, it) => acc + it.calories,
      0,
    );
    session.totalProtein =
      Math.round(session.items.reduce((acc, it) => acc + it.protein, 0) * 10) /
      10;
    session.totalCarbs =
      Math.round(session.items.reduce((acc, it) => acc + it.carbs, 0) * 10) /
      10;
    session.totalFat =
      Math.round(session.items.reduce((acc, it) => acc + it.fat, 0) * 10) / 10;
    session.formattedText = formatItemsToText(session.items);
  }
}
