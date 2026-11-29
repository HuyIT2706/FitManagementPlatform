import { BadRequestException, Injectable } from '@nestjs/common';
import type {
  FoodItem,
  SmartParsedFoodItem,
  SmartParsedGroup,
  SmartParseResponse,
} from '@repo/types';
import { FoodCatalogService } from './food-catalog.service';

const MAX_PARALLEL_SEARCHES = 6;

const GEMINI_CANDIDATE_MODELS = [
  'gemini-3.5-flash-lite',
  'gemini-flash-lite-latest',
  'gemini-2.5-flash-lite',
  'gemini-3.1-flash-lite',
  'gemini-flash-latest',
];

const IMAGE_PARSE_PROMPT = `Bạn là một chuyên gia dinh dưỡng và phân tích ẩm thực Việt Nam. 
                    Nhiệm vụ của bạn là nhìn vào bức ảnh bữa ăn được cung cấp, nhận diện tất cả các món ăn có trong ảnh và ước lượng khối lượng (gram) của từng món dựa trên kích thước khẩu phần thực tế.
                      
                    QUY TẮC BẮT BUỘC:
                    1. Không giải thích, không viết lời mở đầu hay kết luận.
                    2. Chỉ trả về một chuỗi văn bản duy nhất liệt kê danh sách các món ăn theo đúng định dạng: "[khối lượng tính bằng gram]g [tên món ăn]".
                    3. Các món ăn cách nhau bằng dấu phẩy (,).
                    4. Tên món ăn phải rõ ràng bằng tiếng Việt (ví dụ: cơm trắng, ức gà áp chảo, bông cải xanh luộc, phở bò, thịt kho tàu...).
                      
                    Ví dụ định dạng đầu ra mong muốn:
                    200g cơm trắng, 150g ức gà áp chảo, 100g bông cải xanh luộc`;

interface GeminiApiResponse {
  candidates?: Array<{
    content?: {
      parts?: Array<{
        text?: string;
      }>;
    };
  }>;
  error?: {
    code?: number;
    message?: string;
    status?: string;
  };
}

@Injectable()
export class SmartParseService {
  constructor(private readonly foodCatalogService: FoodCatalogService) {}

  parseSmartFoodText(
    rawText: string,
  ): Array<{ query: string; weight: number }> {
    if (!rawText || typeof rawText !== 'string') return [];

    let text = rawText.trim().toLowerCase();

    // 1. Normalize voice-to-text artifacts:
    text = text.replace(/(\d+)[.,]000(?!\d)/g, '$1g');
    text = text.replace(/(\d+)\s*k\b/gi, '$1g');
    text = text.replace(/(\d+)\s*(?:gam|gram|gr)\b/gi, '$1g');

    text = text.replace(
      /(\d+(?:[.,]\d+)?)\s*(?:kg|kí|ký)\b/gi,
      (_, p1: string) => {
        const val = parseFloat(p1.replace(',', '.'));
        return `${Math.round(val * 1000)}g`;
      },
    );

    text = text.replace(
      /(\d+)\s*(?:lạng|lang)\b/gi,
      (_, p1: string) => `${Number(p1) * 100}g `,
    );
    text = text.replace(/(?:^|\s+)nửa lạng(?=\s+|$)/gi, ' 50g ');

    text = text.replace(
      /(\d+)\s*(?:bát|chén)\b/gi,
      (_, p1) => `${Number(p1) * 150}g `,
    );
    text = text.replace(/(?:^|\s+)nửa (?:bát|chén)(?=\s+|$)/gi, ' 75g ');

    text = text.replace(
      /(\d+)\s*(?:quả|hột|trái)\b/gi,
      (_, p1) => `${Number(p1) * 50}g `,
    );
    text = text.replace(/(\d+)\s*đĩa\b/gi, (_, p1) => `${Number(p1) * 200}g `);
    text = text.replace(/(\d+)\s*tô\b/gi, (_, p1) => `${Number(p1) * 350}g `);
    text = text.replace(
      /(\d+)\s*(?:ly|cốc|hộp)\b/gi,
      (_, p1) => `${Number(p1) * 200}g `,
    );

    // Normalize connectives & punctuation to delimiter '|'
    text = text.replace(/[,;+&\n]/g, ' | ');
    text = text.replace(/(?:^|\s+)(?:và|kèm|với|cùng)(?=\s+|$)/gi, ' | ');

    const subPhrases = text
      .split('|')
      .map((s) => s.trim())
      .filter(Boolean);

    const cleanName = (s: string) =>
      s
        .replace(/^(?:\||\s|và|kèm|với)+|(?:\||\s|và|kèm|với)+$/gi, '')
        .replace(/\s+/g, ' ')
        .trim();

    const results: Array<{ query: string; weight: number }> = [];

    for (const phrase of subPhrases) {
      if (/^\d+\s*g\b/i.test(phrase)) {
        const regex = /(\d+)\s*g\s*([^0-9]+)/gi;
        let match: RegExpExecArray | null;
        let matchedAny = false;
        while ((match = regex.exec(phrase)) !== null) {
          matchedAny = true;
          const w = parseInt(match[1] || '100', 10);
          const name = cleanName(match[2] || '');
          if (name) {
            results.push({ query: name, weight: w });
          }
        }
        if (!matchedAny) {
          const name = cleanName(phrase);
          if (name) results.push({ query: name, weight: 100 });
        }
      } else if (/\d+\s*g\b/i.test(phrase)) {
        const regex = /([^0-9]+?)\s*(\d+)\s*g/gi;
        let match: RegExpExecArray | null;
        let matchedAny = false;
        while ((match = regex.exec(phrase)) !== null) {
          matchedAny = true;
          const name = cleanName(match[1] || '');
          const w = parseInt(match[2] || '100', 10);
          if (name) {
            results.push({ query: name, weight: w });
          }
        }
        if (!matchedAny) {
          const name = cleanName(phrase);
          if (name) results.push({ query: name, weight: 100 });
        }
      } else {
        const name = cleanName(phrase);
        if (name && isNaN(Number(name))) {
          results.push({ query: name, weight: 100 });
        }
      }
    }

    return results;
  }

  private async matchParsedItem(item: {
    query: string;
    weight: number;
  }): Promise<SmartParsedGroup> {
    const searchRes = await this.foodCatalogService.searchFoods(
      item.query,
      1,
      6,
    );
    let foodList = searchRes.data || [];

    if (foodList.length === 0 && item.query.includes(' ')) {
      const subTokens = item.query.split(/\s+/).filter(Boolean);
      if (subTokens.length >= 2) {
        const fallbackRes = await this.foodCatalogService.searchFoods(
          subTokens.slice(0, 2).join(' '),
          1,
          4,
        );
        if (fallbackRes.data && fallbackRes.data.length > 0) {
          foodList = fallbackRes.data;
        }
      }
    }

    const matchedFoods: SmartParsedFoodItem[] = foodList.map((f: FoodItem) => ({
      ...f,
      suggestedWeight: item.weight,
      calculatedCalories: Math.round((f.caloriesPer100g * item.weight) / 100),
      calculatedProtein:
        Math.round(((f.proteinPer100g * item.weight) / 100) * 10) / 10,
      calculatedCarbs:
        Math.round(((f.carbsPer100g * item.weight) / 100) * 10) / 10,
      calculatedFat: Math.round(((f.fatPer100g * item.weight) / 100) * 10) / 10,
    }));

    return {
      query: item.query,
      detectedWeight: item.weight,
      matchedFoods,
    };
  }

  async smartParseFoodInput(rawText: string): Promise<SmartParseResponse> {
    const parsedItems = this.parseSmartFoodText(rawText);
    if (parsedItems.length === 0) {
      return { parsedCount: 0, items: [], allFoods: [] };
    }

    const itemsResult: SmartParsedGroup[] = [];
    if (parsedItems.length <= MAX_PARALLEL_SEARCHES) {
      itemsResult.push(
        ...(await Promise.all(
          parsedItems.map((item) => this.matchParsedItem(item)),
        )),
      );
    } else {
      for (let i = 0; i < parsedItems.length; i += MAX_PARALLEL_SEARCHES) {
        const batch = parsedItems.slice(i, i + MAX_PARALLEL_SEARCHES);
        const batchResults = await Promise.all(
          batch.map((item) => this.matchParsedItem(item)),
        );
        itemsResult.push(...batchResults);
      }
    }

    const allFoodsMap = new Map<string, SmartParsedFoodItem>();
    for (const group of itemsResult) {
      for (const enriched of group.matchedFoods) {
        if (!allFoodsMap.has(enriched.id)) {
          allFoodsMap.set(enriched.id, enriched);
        }
      }
    }

    return {
      parsedCount: parsedItems.length,
      items: itemsResult,
      allFoods: Array.from(allFoodsMap.values()),
    };
  }

  async smartParseFoodImage(imageBase64: string): Promise<SmartParseResponse> {
    if (!imageBase64 || typeof imageBase64 !== 'string') {
      throw new BadRequestException('Vui lòng cung cấp hình ảnh bữa ăn.');
    }

    const apiKey = (process.env.GEMINI_API_KEY || '').trim();
    if (!apiKey) {
      throw new BadRequestException(
        'Hệ thống chưa được cấu hình GEMINI_API_KEY trong file .env',
      );
    }

    let mimeType = 'image/jpeg';
    let base64Data = imageBase64.trim();
    if (base64Data.startsWith('data:')) {
      const matches = base64Data.match(
        /^data:([a-zA-Z0-9]+\/[a-zA-Z0-9-.+]+);base64,(.+)$/,
      );
      if (matches && matches[1] && matches[2]) {
        mimeType = matches[1];
        base64Data = matches[2];
      }
    }

    let detectedText = '';
    let lastError = '';

    for (const model of GEMINI_CANDIDATE_MODELS) {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 8000);
      try {
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;

        const response = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            contents: [
              {
                parts: [
                  { text: IMAGE_PARSE_PROMPT },
                  { inline_data: { mime_type: mimeType, data: base64Data } },
                ],
              },
            ],
          }),
        });

        const data = (await response.json()) as GeminiApiResponse;
        const candidateText = data.candidates?.[0]?.content?.parts?.[0]?.text;
        if (candidateText) {
          detectedText = candidateText.trim();
          break;
        } else if (data.error?.message) {
          lastError = data.error.message;
        }
      } catch (err: unknown) {
        lastError = err instanceof Error ? err.message : String(err);
      } finally {
        clearTimeout(timeoutId);
      }
    }

    if (!detectedText) {
      const isHighDemand = lastError.toLowerCase().includes('high demand');
      throw new BadRequestException(
        isHighDemand
          ? 'Hệ thống đang quá tải tạm thời, vui lòng thử lại sau vài giây hoặc tìm món thủ công.'
          : lastError
            ? `Không thể phân tích ảnh: ${lastError}`
            : 'Không thể nhận diện món ăn từ hình ảnh. Vui lòng chụp rõ hơn hoặc nhập thủ công.',
      );
    }

    const lower = detectedText.toLowerCase();
    if (
      lower.includes('không thể nhận diện') ||
      lower.includes('không có món') ||
      lower.includes('không tìm thấy')
    ) {
      return {
        rawDetectedText: detectedText,
        parsedCount: 0,
        items: [],
        allFoods: [],
      };
    }

    const parsed = await this.smartParseFoodInput(detectedText);
    return {
      rawDetectedText: detectedText,
      ...parsed,
    };
  }
}
