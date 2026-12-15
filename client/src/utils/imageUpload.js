/**
 * Compresses an uploaded transfer receipt image file in the browser into a
 * base64 JPEG/WebP/PNG data URL suitable for fast upload and server magic-byte checks.
 */
const ALLOWED_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_RAW_FILE_BYTES = 10 * 1024 * 1024;
const MAX_DIMENSION_PX = 1280;

export function compressReceiptImageFile(file) {
  return new Promise((resolve, reject) => {
    if (!file || !ALLOWED_TYPES.has(file.type)) {
      reject(new Error('يرجى اختيار صورة بصيغة JPG أو PNG أو WebP فقط.'));
      return;
    }
    if (file.size > MAX_RAW_FILE_BYTES) {
      reject(new Error('حجم الصورة كبير جداً (الحد الأقصى 10 ميجابايت).'));
      return;
    }

    const reader = new FileReader();
    reader.onerror = () => reject(new Error('تعذر قراءة ملف الصورة.'));
    reader.onload = () => {
      const originalDataUrl = String(reader.result || '');
      const img = new Image();
      img.onerror = () => reject(new Error('الملف المختار ليس صورة صالحة.'));
      img.onload = () => {
        const width = img.naturalWidth || img.width;
        const height = img.naturalHeight || img.height;
        const scale = Math.min(1, MAX_DIMENSION_PX / Math.max(width, height, 1));
        const targetW = Math.max(1, Math.round(width * scale));
        const targetH = Math.max(1, Math.round(height * scale));

        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve({ imageDataUrl: originalDataUrl, fileName: file.name });
          return;
        }
        ctx.drawImage(img, 0, 0, targetW, targetH);

        const compressedUrl = canvas.toDataURL('image/jpeg', 0.82);
        resolve({
          imageDataUrl: compressedUrl.length < originalDataUrl.length ? compressedUrl : originalDataUrl,
          fileName: file.name,
        });
      };
      img.src = originalDataUrl;
    };
    reader.readAsDataURL(file);
  });
}
