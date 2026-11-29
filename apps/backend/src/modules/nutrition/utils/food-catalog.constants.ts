export interface CreateFoodInput {
  name: string;
  caloriesPer100g: number;
  proteinPer100g: number;
  carbsPer100g: number;
  fatPer100g: number;
  fiberPer100g?: number;
  category?: string;
  imageUrl?: string;
}

export interface SmartCategoryRule {
  includeKeywords: string[];
  excludeKeywords: string[];
  startsWithKeywords: string[];
}

export const FOOD_ITEM_SELECT = {
  id: true,
  name: true,
  caloriesPer100g: true,
  proteinPer100g: true,
  carbsPer100g: true,
  fatPer100g: true,
  fiberPer100g: true,
  category: true,
  imageUrl: true,
} as const;

export const MEAL_PLANNER_FOOD_SELECT = {
  id: true,
  name: true,
  caloriesPer100g: true,
  proteinPer100g: true,
  carbsPer100g: true,
  fatPer100g: true,
  category: true,
  imageUrl: true,
} as const;

export const SMART_CATEGORY_FILTERS: Record<string, SmartCategoryRule> = {
  VEG: {
    includeKeywords: [
      'rau',
      'cải',
      'muống',
      'xà lách',
      'súp lơ',
      'cà rốt',
      'bí đỏ',
      'bí đao',
      'bí xanh',
      'cà chua',
      'bắp cải',
      'cải thìa',
      'cải ngọt',
      'mồng tơi',
      'rau ngót',
      'su hào',
      'su su',
      'đậu bắp',
      'dưa chuột',
      'dưa leo',
      'măng',
      'nấm',
      'cần tây',
      'bông cải',
      'ớt chuông',
      'củ dền',
      'củ cải',
      'mướp',
      'bầu',
      'hoa chuối',
      'giá đỗ',
      'ngó sen',
    ],
    excludeKeywords: [
      'bánh',
      'kẹo',
      'chè',
      'snack',
      'nem rán',
      'chả giò',
      'bún',
      'phở',
      'miến',
    ],
    startsWithKeywords: [
      'rau',
      'cải',
      'củ',
      'xà lách',
      'súp lơ',
      'bông cải',
      'cà chua',
      'dưa chuột',
      'bí',
    ],
  },
  MEAT: {
    includeKeywords: [
      'thịt',
      'cá',
      'gà',
      'bò',
      'heo',
      'lợn',
      'tôm',
      'cua',
      'mực',
      'lươn',
      'vịt',
      'ngan',
      'cừu',
      'ức gà',
      'cá hồi',
      'cá thu',
      'cá basa',
      'cá lóc',
      'cá rô',
      'cá ngừ',
      'bê',
      'chả lụa',
      'giò lụa',
      'hải sản',
    ],
    excludeKeywords: [
      'bánh bao',
      'bánh mì',
      'bánh canh',
      'bánh quy',
      'kẹo',
      'snack',
    ],
    startsWithKeywords: [
      'thịt',
      'ức gà',
      'cá',
      'gà',
      'bò',
      'tôm',
      'mực',
      'lươn',
      'chả lụa',
    ],
  },
  EGG: {
    includeKeywords: [
      'trứng',
      'sữa',
      'phô mai',
      'pho mát',
      'cheese',
      'sữa chua',
      'yogurt',
      'whey',
      'váng sữa',
    ],
    excludeKeywords: ['bánh', 'kẹo', 'chè', 'trà sữa'],
    startsWithKeywords: ['trứng', 'sữa', 'sữa chua', 'phô mai', 'whey'],
  },
  RICE: {
    includeKeywords: [
      'cơm',
      'gạo',
      'yến mạch',
      'khoai lang',
      'khoai tây',
      'bánh mì',
      'bún',
      'phở',
      'miến',
      'ngô',
      'bắp',
      'nui',
      'mì ý',
      'spaghetti',
      'bánh canh',
    ],
    excludeKeywords: ['bánh ngọt', 'kẹo', 'snack', 'bánh quy'],
    startsWithKeywords: ['cơm', 'gạo', 'yến mạch', 'khoai', 'bún', 'phở'],
  },
  FRUIT: {
    includeKeywords: [
      'chuối',
      'táo',
      'cam',
      'quýt',
      'xoài',
      'dưa hấu',
      'ổi',
      'nho',
      'dứa',
      'thơm',
      'khóm',
      'bơ',
      'lê',
      'thanh long',
      'đu đủ',
      'dâu',
      'bưởi',
      'đào',
      'mận',
      'kiwi',
      'chôm chôm',
      'sầu riêng',
      'vải',
      'nhãn',
      'măng cụt',
      'lựu',
      'mãng cầu',
      'chanh leo',
      'quả',
      'trái',
    ],
    excludeKeywords: ['bánh', 'kẹo', 'nước ngọt', 'mứt', 'chè'],
    startsWithKeywords: [
      'chuối',
      'táo',
      'cam',
      'xoài',
      'dưa hấu',
      'ổi',
      'nho',
      'bơ',
      'thanh long',
    ],
  },
};

/**
 * Normalizes common Vietnamese typos and shorthand synonyms for smart food search.
 */
export function normalizeFoodSearchTerm(trimmedQuery: string): string {
  let normalized = trimmedQuery.toLowerCase();
  normalized = normalized.replace(/(^|\s+)ứ\s*gà(?=\s|$)/gi, '$1ức gà');
  normalized = normalized.replace(
    /(?:không|khong|k|ko)\s+da(?=\s|$)/gi,
    'bỏ da',
  );
  normalized = normalized.replace(
    /(?:không|khong|k|ko)\s+đường(?=\s|$)/gi,
    'không đường',
  );
  return normalized;
}
