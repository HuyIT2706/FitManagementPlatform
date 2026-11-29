import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type {
  GenerateMealPlanDto,
  GeneratedMealPlanItem,
  GeneratedMealPlanResponse,
  GeneratedMealSession,
} from '@repo/types';
import { PrismaService } from '../../../prisma/prisma.service';
import { FoodCatalogService } from './food-catalog.service';
import {
  buildMealSession,
  calcHealthyOilGrams,
  createPlanItem,
  MEAL_MACRO_WEIGHTS,
  MealKey,
  partitionMealPlannerPools,
  pickFood,
  rebalanceMealPlanMacros,
  removeTones,
  resolveDietarySafetyRules,
  solveDiscreteMeal,
} from '../utils/meal-planner.helper';

@Injectable()
export class MealPlannerService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly foodCatalogService: FoodCatalogService,
  ) {}

  async generateMealPlan(
    currentUserId: string,
    dto: GenerateMealPlanDto,
  ): Promise<GeneratedMealPlanResponse> {
    const targetUserId =
      dto.studentId && dto.studentId.trim() !== ''
        ? dto.studentId.trim()
        : currentUserId;

    const [user, catalogFoods] = await Promise.all([
      this.prisma.user.findUnique({
        where: { id: targetUserId },
        select: {
          id: true,
          role: true,
          tdee: true,
          goal: true,
          caloriesOffset: true,
          mealFrequency: true,
          healthConditions: true,
          dietaryPreferences: true,
          nutritionTargets: {
            orderBy: { effectiveDate: 'desc' },
            take: 1,
            select: {
              targetCalo: true,
              targetProtein: true,
              targetCarbs: true,
              targetFat: true,
            },
          },
        },
      }),
      this.foodCatalogService.getMealPlannerCatalog(),
    ]);

    if (!user) {
      throw new NotFoundException(
        'Không tìm thấy thông tin người dùng / học viên.',
      );
    }

    const latestTarget = user.nutritionTargets?.[0] || null;
    const targetCalories = Math.max(
      1000,
      Number(
        dto.targetCalories || latestTarget?.targetCalo || user.tdee || 2000,
      ),
    );
    const targetProtein = Math.max(
      40,
      Number(
        dto.targetProtein ||
          latestTarget?.targetProtein ||
          Math.round((targetCalories * 0.3) / 4),
      ),
    );
    const targetCarbs = Math.max(
      50,
      Number(
        dto.targetCarbs ||
          latestTarget?.targetCarbs ||
          Math.round((targetCalories * 0.4) / 4),
      ),
    );
    const targetFat = Math.max(
      20,
      Number(
        dto.targetFat ||
          latestTarget?.targetFat ||
          Math.round((targetCalories * 0.3) / 9),
      ),
    );

    const preferences =
      Array.isArray(dto.dietaryPreferences) && dto.dietaryPreferences.length > 0
        ? dto.dietaryPreferences
        : user.dietaryPreferences || [];

    const rawAllergies = [
      ...(Array.isArray(dto.healthConditions) && dto.healthConditions.length > 0
        ? dto.healthConditions
        : user.healthConditions || []),
      ...preferences,
    ];

    const rawGoal = dto.goal || user.goal || '';
    const normGoal = removeTones(rawGoal).toUpperCase();

    const isGainingWeight =
      normGoal.includes('GAIN') ||
      normGoal.includes('TANG') ||
      normGoal.includes('BULK') ||
      (typeof user.caloriesOffset === 'number' && user.caloriesOffset > 150) ||
      (Boolean(user.tdee) && targetCalories > (user.tdee || 2000) + 200);

    const isLosingWeight =
      !isGainingWeight ||
      normGoal.includes('LOSE') ||
      normGoal.includes('GIAM') ||
      normGoal.includes('CUT') ||
      (typeof user.caloriesOffset === 'number' && user.caloriesOffset < 0) ||
      (Boolean(user.tdee) && targetCalories < (user.tdee || 2000));

    const effectiveFrequency =
      dto.mealFrequency ||
      user.mealFrequency ||
      (dto.selectedMeals?.length ? undefined : 3);

    const activeMeals = this.resolveActiveMeals(
      dto.selectedMeals,
      effectiveFrequency,
    );
    const isFewMeals = activeMeals.length <= 2;

    const { bannedArr, isVegan } = resolveDietarySafetyRules(
      rawAllergies,
      preferences,
    );

    const pools = partitionMealPlannerPools(catalogFoods, bannedArr, {
      isGainingWeight,
      isVegan,
      isFewMeals,
    });

    const totalCalW = activeMeals.reduce(
      (acc, m) => acc + (MEAL_MACRO_WEIGHTS.cal[m] || 1),
      0,
    );
    const totalProtW = activeMeals.reduce(
      (acc, m) => acc + (MEAL_MACRO_WEIGHTS.prot[m] || 1),
      0,
    );
    const totalCarbW = activeMeals.reduce(
      (acc, m) => acc + (MEAL_MACRO_WEIGHTS.carb[m] || 1),
      0,
    );
    const totalFatW = activeMeals.reduce(
      (acc, m) => acc + (MEAL_MACRO_WEIGHTS.fat[m] || 1),
      0,
    );

    // Effective macro targets: 100% Protein, 95% Carbs, 90% Fat
    const effectiveTargetProtein = targetProtein * 1.0;
    const effectiveTargetCarbs = targetCarbs * 0.95;
    const effectiveTargetFat = targetFat * 0.9;

    const mealCalTarget = (m: MealKey) =>
      (targetCalories * (MEAL_MACRO_WEIGHTS.cal[m] || 1)) / totalCalW;
    const mealProtTarget = (m: MealKey) =>
      (effectiveTargetProtein * (MEAL_MACRO_WEIGHTS.prot[m] || 1)) / totalProtW;
    const mealCarbTarget = (m: MealKey) =>
      (effectiveTargetCarbs * (MEAL_MACRO_WEIGHTS.carb[m] || 1)) / totalCarbW;
    const mealFatTarget = (m: MealKey) =>
      (effectiveTargetFat * (MEAL_MACRO_WEIGHTS.fat[m] || 1)) / totalFatW;

    const solverOptions = { isFewMeals, isGainingWeight };
    const usedFoodIds = new Set<string>();

    // 4.1 Breakfast
    let breakfastItems: GeneratedMealPlanItem[] = [];
    if (activeMeals.includes('breakfast')) {
      const bProtFood = pickFood(
        pools.effectiveBProtPool,
        usedFoodIds,
        'trung ga ta luoc',
        pools.effectiveMProtPool,
      );
      usedFoodIds.add(bProtFood.id);
      const bCarbFood = pickFood(
        pools.effectiveBCarbPool,
        usedFoodIds,
        'banh mi den',
        pools.effectiveLCarbPool,
      );
      usedFoodIds.add(bCarbFood.id);
      const bFruitFood = pickFood(
        pools.effectiveFruitPool,
        usedFoodIds,
        'chuoi tieu',
      );
      usedFoodIds.add(bFruitFood.id);

      breakfastItems = solveDiscreteMeal(
        mealCalTarget('breakfast'),
        mealProtTarget('breakfast'),
        mealCarbTarget('breakfast'),
        mealFatTarget('breakfast'),
        bProtFood,
        bCarbFood,
        [createPlanItem(bFruitFood, 100)],
        solverOptions,
      );
    }

    // 4.2 Lunch
    let lunchItems: GeneratedMealPlanItem[] = [];
    if (activeMeals.includes('lunch')) {
      const lProtFood = pickFood(
        pools.effectiveMProtPool,
        usedFoodIds,
        'uc ga',
      );
      usedFoodIds.add(lProtFood.id);
      const lCarbFood = pickFood(
        pools.effectiveLCarbPool,
        usedFoodIds,
        'com trang',
      );
      usedFoodIds.add(lCarbFood.id);
      const lVegFood = pickFood(pools.effectiveVegPool, usedFoodIds, 'sup lo');
      usedFoodIds.add(lVegFood.id);

      const extraItems = [createPlanItem(lVegFood, 150)];
      const lOilGrams = calcHealthyOilGrams(mealFatTarget('lunch'), 5);
      if (lOilGrams > 0) {
        extraItems.push(createPlanItem(pools.dbHealthyOil, lOilGrams));
      }

      lunchItems = solveDiscreteMeal(
        mealCalTarget('lunch'),
        mealProtTarget('lunch'),
        mealCarbTarget('lunch'),
        mealFatTarget('lunch'),
        lProtFood,
        lCarbFood,
        extraItems,
        solverOptions,
      );
    }

    // 4.3 Dinner
    let dinnerItems: GeneratedMealPlanItem[] = [];
    if (activeMeals.includes('dinner')) {
      const isLunchChicken = lunchItems.some((it) =>
        removeTones(it.foodName).includes('ga'),
      );
      const dProtCandidates = pools.effectiveMProtPool.filter(
        (p) =>
          !usedFoodIds.has(p.id) &&
          (isLunchChicken ? !removeTones(p.name).includes('ga') : true),
      );
      const dProtFood =
        dProtCandidates[0] ||
        pickFood(pools.effectiveMProtPool, usedFoodIds, 'bo');
      usedFoodIds.add(dProtFood.id);

      const dCarbFood = pickFood(
        pools.effectiveDCarbPool,
        usedFoodIds,
        'gao lut',
      );
      usedFoodIds.add(dCarbFood.id);
      const dVegFood = pickFood(pools.effectiveVegPool, usedFoodIds, 'cai');
      usedFoodIds.add(dVegFood.id);

      const dExtraItems = [createPlanItem(dVegFood, 150)];
      const dOilGrams = calcHealthyOilGrams(mealFatTarget('dinner'), 8);
      if (dOilGrams > 0) {
        dExtraItems.push(createPlanItem(pools.dbDinnerOil, dOilGrams));
      }

      dinnerItems = solveDiscreteMeal(
        mealCalTarget('dinner'),
        mealProtTarget('dinner'),
        mealCarbTarget('dinner'),
        mealFatTarget('dinner'),
        dProtFood,
        dCarbFood,
        dExtraItems,
        solverOptions,
      );
    }

    // 4.4 Morning snack
    let morningSnackItems: GeneratedMealPlanItem[] = [];
    if (activeMeals.includes('morningSnack')) {
      const msFruitFood = pickFood(
        pools.effectiveFruitPool,
        usedFoodIds,
        'chuoi',
      );
      usedFoodIds.add(msFruitFood.id);

      if (pools.sDairyPool.length > 0) {
        const msDairyFood = pickFood(pools.sDairyPool, usedFoodIds, 'hy lap');
        usedFoodIds.add(msDairyFood.id);
        morningSnackItems = [
          createPlanItem(msFruitFood, 100),
          createPlanItem(msDairyFood, 100),
        ];
      } else if (pools.sNutPool.length > 0) {
        const msNutFood = pickFood(pools.sNutPool, usedFoodIds);
        usedFoodIds.add(msNutFood.id);
        morningSnackItems = [
          createPlanItem(msFruitFood, 100),
          createPlanItem(msNutFood, 25),
        ];
      } else {
        const msExtraCarb = pickFood(
          pools.effectiveBCarbPool,
          usedFoodIds,
          'khoai lang',
        );
        usedFoodIds.add(msExtraCarb.id);
        morningSnackItems = [
          createPlanItem(msFruitFood, 100),
          createPlanItem(msExtraCarb, 100),
        ];
      }
    }

    // 4.5 Afternoon snack
    let afternoonSnackItems: GeneratedMealPlanItem[] = [];
    if (activeMeals.includes('afternoonSnack')) {
      const asFruitFood = pickFood(
        pools.effectiveFruitPool,
        usedFoodIds,
        'tao',
      );
      usedFoodIds.add(asFruitFood.id);

      if (pools.sNutPool.length > 0) {
        const asNutFood = pickFood(pools.sNutPool, usedFoodIds, 'hanh nhan');
        usedFoodIds.add(asNutFood.id);
        afternoonSnackItems = [
          createPlanItem(asFruitFood, 100),
          createPlanItem(asNutFood, 25),
        ];
      } else if (pools.sDairyPool.length > 0) {
        const asDairyFood = pickFood(pools.sDairyPool, usedFoodIds);
        usedFoodIds.add(asDairyFood.id);
        afternoonSnackItems = [
          createPlanItem(asFruitFood, 100),
          createPlanItem(asDairyFood, 100),
        ];
      } else {
        const asExtraCarb = pickFood(
          pools.effectiveBCarbPool,
          usedFoodIds,
          'bap',
        );
        usedFoodIds.add(asExtraCarb.id);
        afternoonSnackItems = [
          createPlanItem(asFruitFood, 100),
          createPlanItem(asExtraCarb, 100),
        ];
      }
    }

    // 4.6 Snack
    let snackItems: GeneratedMealPlanItem[] = [];
    if (activeMeals.includes('snack')) {
      const sFruitFood = pickFood(pools.effectiveFruitPool, usedFoodIds, 'tao');
      usedFoodIds.add(sFruitFood.id);

      if (pools.sDairyPool.length > 0) {
        const sDairyFood = pickFood(
          pools.sDairyPool,
          usedFoodIds,
          'khong duong',
        );
        usedFoodIds.add(sDairyFood.id);
        snackItems = [
          createPlanItem(sFruitFood, 100),
          createPlanItem(sDairyFood, 100),
        ];
      } else if (pools.sNutPool.length > 0) {
        const sNutFood = pickFood(pools.sNutPool, usedFoodIds);
        usedFoodIds.add(sNutFood.id);
        snackItems = [
          createPlanItem(sFruitFood, 100),
          createPlanItem(sNutFood, 25),
        ];
      } else {
        const sExtraCarb = pickFood(
          pools.effectiveBCarbPool,
          usedFoodIds,
          'khoai lang',
        );
        usedFoodIds.add(sExtraCarb.id);
        snackItems = [
          createPlanItem(sFruitFood, 100),
          createPlanItem(sExtraCarb, 100),
        ];
      }

      if (
        (targetCalories >= 2000 || mealCalTarget('snack') > 250) &&
        pools.sDairyPool.length > 0 &&
        pools.sNutPool.length > 0
      ) {
        const sNutFood = pickFood(pools.sNutPool, usedFoodIds);
        usedFoodIds.add(sNutFood.id);
        snackItems.push(createPlanItem(sNutFood, 25));
      }
    }

    const meals: GeneratedMealSession[] = [];
    if (activeMeals.includes('breakfast') && breakfastItems.length > 0) {
      meals.push(buildMealSession('breakfast', 'Bữa Sáng', breakfastItems));
    }
    if (activeMeals.includes('morningSnack') && morningSnackItems.length > 0) {
      meals.push(
        buildMealSession('morningSnack', 'Phụ Sáng', morningSnackItems),
      );
    }
    if (activeMeals.includes('lunch') && lunchItems.length > 0) {
      meals.push(buildMealSession('lunch', 'Bữa Trưa', lunchItems));
    }
    if (
      activeMeals.includes('afternoonSnack') &&
      afternoonSnackItems.length > 0
    ) {
      meals.push(
        buildMealSession('afternoonSnack', 'Phụ Chiều', afternoonSnackItems),
      );
    }
    if (activeMeals.includes('dinner') && dinnerItems.length > 0) {
      meals.push(buildMealSession('dinner', 'Bữa Tối', dinnerItems));
    }
    if (activeMeals.includes('snack') && snackItems.length > 0) {
      meals.push(buildMealSession('snack', 'Bữa Phụ', snackItems));
    }

    rebalanceMealPlanMacros(
      meals,
      pools.foodMap,
      { targetProtein, targetCarbs, targetFat },
      { dbHealthyOil: pools.dbHealthyOil, dbDinnerOil: pools.dbDinnerOil },
    );

    const calculatedCalories = meals.reduce(
      (acc, m) => acc + m.totalCalories,
      0,
    );
    const calculatedProtein =
      Math.round(meals.reduce((acc, m) => acc + m.totalProtein, 0) * 10) / 10;
    const calculatedCarbs =
      Math.round(meals.reduce((acc, m) => acc + m.totalCarbs, 0) * 10) / 10;
    const calculatedFat =
      Math.round(meals.reduce((acc, m) => acc + m.totalFat, 0) * 10) / 10;

    const skinAdvice = isLosingWeight
      ? ' Đã tự động lọc sạch các loại thịt có da (da gà, da heo...) để cắt giảm chất béo bão hòa, hỗ trợ thâm hụt calo giảm mỡ tối ưu.'
      : isGainingWeight
        ? ' Chế độ tăng cân/tăng cơ: Cho phép đạm tự nhiên có da hợp lý để hỗ trợ thặng dư calo.'
        : '';

    const mealCountDesc =
      activeMeals.length === 2
        ? 'Phân bổ năng lượng tối ưu cho chế độ 2 bữa/ngày (Intermittent Fasting 16/8).'
        : activeMeals.length === 3
          ? 'Phân bổ cân bằng theo chế độ 3 bữa chính truyền thống (Sáng, Trưa, Tối).'
          : 'Phân bổ đều theo chế độ 4 bữa (3 bữa chính + 1 bữa phụ dinh dưỡng).';

    const findSessionText = (key: MealKey) =>
      meals.find((m) => m.mealKey === key)?.formattedText || '';

    const formattedPlan = {
      breakfast: findSessionText('breakfast'),
      morningSnack: findSessionText('morningSnack'),
      lunch: findSessionText('lunch'),
      afternoonSnack: findSessionText('afternoonSnack'),
      dinner: findSessionText('dinner'),
      snack:
        findSessionText('snack') ||
        findSessionText('afternoonSnack') ||
        findSessionText('morningSnack'),
      note: isLosingWeight
        ? 'Mục tiêu Giảm Cân / Giảm Mỡ: Ưu tiên thịt nạc bỏ da, chế biến luộc/hấp/áp chảo ít dầu. Uống đủ 2 - 2.5L nước/ngày. Thực phẩm cân sống trừ cơm trắng.'
        : 'Uống đủ 2 - 2.5L nước/ngày. Ưu tiên chế biến luộc, hấp hoặc áp chảo, xào ít dầu. Thực phẩm cân sống trừ cơm trắng.',
    };

    const coachAdvice = `Thực đơn Eat Clean chuẩn theo mục tiêu ${targetCalories} kcal (P: ${targetProtein}g, C: ${targetCarbs}g, F: ${targetFat}g) chia làm ${activeMeals.length} bữa. ${mealCountDesc}${skinAdvice} Đã tự động loại bỏ các món ngọt, đồ sống và thực phẩm dị ứng.`;

    if (dto.saveToDatabase) {
      const [studentProfile, userTarget] = await Promise.all([
        this.prisma.studentProfile.findFirst({
          where: { studentId: targetUserId },
          select: { trainer: { select: { id: true } } },
        }),
        this.prisma.nutritionTarget.findFirst({
          where: {
            studentId: targetUserId,
            prescribedMealPlan: { not: null },
          },
          orderBy: { effectiveDate: 'desc' },
          select: { prescribedMealPlan: true },
        }),
      ]);

      if (
        currentUserId === targetUserId &&
        studentProfile?.trainer &&
        userTarget?.prescribedMealPlan &&
        user.role !== 'PT' &&
        user.role !== 'ADMIN'
      ) {
        throw new BadRequestException(
          'Bạn đã có thực đơn chỉ định từ Huấn luyện viên, không thể tự tạo thực đơn mới.',
        );
      }

      await this.prisma.nutritionTarget.create({
        data: {
          studentId: targetUserId,
          targetCalo: targetCalories,
          targetProtein,
          targetCarbs,
          targetFat,
          prescribedMealPlan: JSON.stringify(formattedPlan),
        },
      });
    }

    return {
      targetCalories,
      targetProtein,
      targetCarbs,
      targetFat,
      calculatedCalories,
      calculatedProtein,
      calculatedCarbs,
      calculatedFat,
      allergiesFiltered: bannedArr,
      dietaryPreferencesApplied: preferences,
      meals,
      formattedPlan,
      coachAdvice,
    };
  }

  private resolveActiveMeals(
    selectedMeals?: GenerateMealPlanDto['selectedMeals'],
    effectiveFrequency?: number | null,
  ): MealKey[] {
    if (
      selectedMeals &&
      Array.isArray(selectedMeals) &&
      selectedMeals.length >= 1
    ) {
      return selectedMeals as MealKey[];
    }
    switch (effectiveFrequency) {
      case 2:
        return ['breakfast', 'dinner'];
      case 3:
        return ['breakfast', 'lunch', 'dinner'];
      case 4:
      default:
        return ['breakfast', 'lunch', 'dinner', 'snack'];
    }
  }
}
