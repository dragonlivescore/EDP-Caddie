import { MAX_POSTGRES_SESSION_AGE_MS } from "@/lib/auth/constants";

export interface PostgresSessionPayload {
  uid: string;
  sv: number;
  iat: number;
}

const MAX_CLOCK_SKEW_MS = 60 * 1000;

export function decodeBase64UrlBytes(input: string): Uint8Array | null {
  if (!input || !/^[A-Za-z0-9_-]+$/.test(input)) {
    return null;
  }
  let base64 = input.replace(/-/g, "+").replace(/_/g, "/");
  const pad = base64.length % 4;
  if (pad === 2) base64 += "==";
  else if (pad === 3) base64 += "=";
  else if (pad === 1) return null;

  try {
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  } catch {
    return null;
  }
}

export async function verifyPostgresSessionTokenEdge(
  token: string,
  secret: string,
  nowMs: number = Date.now()
): Promise<PostgresSessionPayload | null> {
  if (!token || !secret) return null;
  const parts = token.split(".");
  if (parts.length !== 2 || !parts[0] || !parts[1]) return null;
  const [payloadB64, sigB64] = parts;

  const sigBytes = decodeBase64UrlBytes(sigB64);
  if (!sigBytes) return null;

  try {
    const encoder = new TextEncoder();
    const key = await crypto.subtle.importKey(
      "raw",
      encoder.encode(secret),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["verify"]
    );
    const valid = await crypto.subtle.verify(
      "HMAC",
      key,
      sigBytes as BufferSource,
      encoder.encode(payloadB64)
    );
    if (!valid) return null;

    const payloadBytes = decodeBase64UrlBytes(payloadB64);
    if (!payloadBytes) return null;
    const jsonText = new TextDecoder().decode(payloadBytes);
    const parsed = JSON.parse(jsonText) as {
      uid?: unknown;
      sv?: unknown;
      iat?: unknown;
    };

    if (typeof parsed.uid !== "string" || parsed.uid.length === 0) return null;
    if (
      typeof parsed.sv !== "number" ||
      !Number.isInteger(parsed.sv) ||
      parsed.sv < 1
    ) {
      return null;
    }
    if (typeof parsed.iat !== "number" || !Number.isFinite(parsed.iat)) {
      return null;
    }
    if (
      nowMs - parsed.iat > MAX_POSTGRES_SESSION_AGE_MS ||
      parsed.iat > nowMs + MAX_CLOCK_SKEW_MS
    ) {
      return null;
    }

    return { uid: parsed.uid, sv: parsed.sv, iat: parsed.iat };
  } catch {
    return null;
  }
}
