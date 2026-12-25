"use client";

const DEFAULT_MAX_DIMENSION = 400;
const DEFAULT_QUALITY = 0.82;
const SKIP_COMPRESS_UNDER_BYTES = 70 * 1024; // 70 KB

/**
 * Tự động thu nhỏ (tối đa 400x400px) và nén ảnh chân dung sang WebP/JPEG
 * trước khi tải lên Supabase Storage nhằm tiết kiệm tối đa Storage (1 GB) và Egress (5 GB).
 * Nếu trình duyệt không hỗ trợ Canvas hoặc file đã nhỏ, trả lại file gốc an toàn.
 */
export async function compressAvatarImageFile(
  file: File,
  options?: { maxDimension?: number; quality?: number }
): Promise<File> {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return file;
  }
  if (!file.type.startsWith("image/") || file.size <= SKIP_COMPRESS_UNDER_BYTES) {
    return file;
  }

  const maxDim = options?.maxDimension ?? DEFAULT_MAX_DIMENSION;
  const quality = options?.quality ?? DEFAULT_QUALITY;

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("IMAGE_DECODE_FAILED"));
      el.src = objectUrl;
    });

    const srcW = img.naturalWidth || img.width;
    const srcH = img.naturalHeight || img.height;
    if (!srcW || !srcH) return file;

    const scale = Math.min(1, maxDim / Math.max(srcW, srcH));
    const dstW = Math.max(1, Math.round(srcW * scale));
    const dstH = Math.max(1, Math.round(srcH * scale));

    const canvas = document.createElement("canvas");
    canvas.width = dstW;
    canvas.height = dstH;
    const ctx = canvas.getContext("2d");
    if (!ctx) return file;

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, 0, 0, dstW, dstH);

    const tryEncode = (mime: "image/webp" | "image/jpeg"): Promise<Blob | null> =>
      new Promise((resolve) => {
        canvas.toBlob((blob) => resolve(blob), mime, quality);
      });

    let blob = await tryEncode("image/webp");
    let outMime: "image/webp" | "image/jpeg" = "image/webp";
    let outExt = "webp";

    if (!blob || blob.type !== "image/webp") {
      blob = await tryEncode("image/jpeg");
      outMime = "image/jpeg";
      outExt = "jpg";
    }

    if (!blob || blob.size >= file.size) {
      return file;
    }

    const baseName = file.name.replace(/\.[^.]+$/, "") || "avatar";
    return new File([blob], `${baseName}.${outExt}`, {
      type: outMime,
      lastModified: Date.now(),
    });
  } catch {
    return file;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
