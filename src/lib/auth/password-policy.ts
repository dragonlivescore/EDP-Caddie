import { randomInt } from "node:crypto";

export const MIN_PASSWORD_LENGTH = 8;
export const MAX_PASSWORD_LENGTH = 128;

// Không chứa ký tự dễ nhầm lẫn: 0/O/o, 1/l/I
const UPPER_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ";
const LOWER_CHARS = "abcdefghijkmnpqrstuvwxyz";
const DIGIT_CHARS = "23456789";
const SPECIAL_CHARS = "@#%&*!";
const ALL_CHARS = UPPER_CHARS + LOWER_CHARS + DIGIT_CHARS + SPECIAL_CHARS;

export interface PasswordValidationResult {
  ok: boolean;
  errors: string[];
}

export function validatePasswordStrength(password: string): PasswordValidationResult {
  const errors: string[] = [];

  if (typeof password !== "string" || password.length === 0) {
    return { ok: false, errors: ["Vui lòng nhập mật khẩu."] };
  }

  if (password.length < MIN_PASSWORD_LENGTH) {
    errors.push(`Mật khẩu phải có ít nhất ${MIN_PASSWORD_LENGTH} ký tự.`);
  }
  if (password.length > MAX_PASSWORD_LENGTH) {
    errors.push(`Mật khẩu không được vượt quá ${MAX_PASSWORD_LENGTH} ký tự.`);
  }
  if (password !== password.trim()) {
    errors.push("Mật khẩu không được bắt đầu hoặc kết thúc bằng khoảng trắng.");
  }
  if (/[\u0000-\u001F\u007F]/.test(password)) {
    errors.push("Mật khẩu không được chứa ký tự điều khiển không hợp lệ.");
  }
  if (!/[A-Z]/.test(password)) {
    errors.push("Mật khẩu phải có ít nhất 1 chữ cái in hoa (A–Z).");
  }
  if (!/[a-z]/.test(password)) {
    errors.push("Mật khẩu phải có ít nhất 1 chữ cái thường (a–z).");
  }
  if (!/[0-9]/.test(password)) {
    errors.push("Mật khẩu phải có ít nhất 1 chữ số (0–9).");
  }

  return { ok: errors.length === 0, errors };
}

/**
 * Sinh mật khẩu tạm an toàn bằng CSPRNG (node:crypto randomInt).
 * Loại bỏ các ký tự dễ nhầm (0/O/o, 1/l/I) và đảm bảo đủ hoa, thường, số, ký tự đặc biệt.
 * Chỉ dùng ở phía server (API route / server service).
 */
export function generateSecureTemporaryPassword(length = 10): string {
  const safeLength = Math.max(MIN_PASSWORD_LENGTH, Math.min(32, Math.floor(length)));
  const chars: string[] = [
    UPPER_CHARS[randomInt(UPPER_CHARS.length)],
    LOWER_CHARS[randomInt(LOWER_CHARS.length)],
    DIGIT_CHARS[randomInt(DIGIT_CHARS.length)],
    SPECIAL_CHARS[randomInt(SPECIAL_CHARS.length)],
  ];

  while (chars.length < safeLength) {
    chars.push(ALL_CHARS[randomInt(ALL_CHARS.length)]);
  }

  // Fisher-Yates shuffle bằng CSPRNG
  for (let i = chars.length - 1; i > 0; i -= 1) {
    const j = randomInt(i + 1);
    const tmp = chars[i];
    chars[i] = chars[j];
    chars[j] = tmp;
  }

  return chars.join("");
}
