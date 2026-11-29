export interface CompressImageOptions {
  maxDimension: number;
  quality?: number;
  maxFileSizeBytes?: number;
  invalidTypeMessage?: string;
  maxSizeMessage?: string;
  readErrorMessage?: string;
  emptyFileMessage?: string;
  loadErrorMessage?: string;
  fallbackMaxResultLength?: number;
}
export function compressDataUrlImage(
  file: File,
  options: CompressImageOptions,
): Promise<string> {
  const {
    maxDimension,
    quality = 0.85,
    maxFileSizeBytes,
    invalidTypeMessage = "Vui lòng chọn tệp định dạng hình ảnh (.jpg, .jpeg, .png, .webp)",
    maxSizeMessage = "Kích thước ảnh vượt quá giới hạn",
    readErrorMessage = "Không thể đọc tệp hình ảnh",
    emptyFileMessage = "Tệp hình ảnh rỗng",
    loadErrorMessage = "Định dạng ảnh không hỗ trợ hoặc tệp bị lỗi",
    fallbackMaxResultLength,
  } = options;

  return new Promise((resolve, reject) => {
    if (!file.type.startsWith("image/")) {
      return reject(new Error(invalidTypeMessage));
    }

    if (maxFileSizeBytes !== undefined && file.size > maxFileSizeBytes) {
      return reject(new Error(maxSizeMessage));
    }

    const reader = new FileReader();
    reader.onerror = () => reject(new Error(readErrorMessage));
    reader.onload = (event) => {
      const result = event.target?.result as string;
      if (!result) {
        return reject(new Error(emptyFileMessage));
      }

      const img = new window.Image();
      img.onerror = () => {
        if (
          fallbackMaxResultLength !== undefined &&
          result.length < fallbackMaxResultLength
        ) {
          resolve(result);
        } else {
          reject(new Error(loadErrorMessage));
        }
      };

      img.onload = () => {
        try {
          const canvas = document.createElement("canvas");
          let { width, height } = img;

          if (width > height) {
            if (width > maxDimension) {
              height = Math.round((height * maxDimension) / width);
              width = maxDimension;
            }
          } else if (height > maxDimension) {
            width = Math.round((width * maxDimension) / height);
            height = maxDimension;
          }

          canvas.width = Math.max(1, width);
          canvas.height = Math.max(1, height);

          const ctx = canvas.getContext("2d");
          if (!ctx) {
            return resolve(result);
          }

          ctx.drawImage(img, 0, 0, width, height);
          const compressed = canvas.toDataURL("image/jpeg", quality);
          resolve(compressed);
        } catch {
          resolve(result);
        }
      };

      img.src = result;
    };

    reader.readAsDataURL(file);
  });
}
