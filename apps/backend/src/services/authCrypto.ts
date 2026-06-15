import { scrypt, randomBytes, timingSafeEqual, createHmac } from "node:crypto";
import { promisify } from "node:util";

const scryptAsync = promisify(scrypt);

/**
 * Encodes string or buffer to base64url format.
 */
function base64url(str: string | Buffer): string {
  const base64 = typeof str === "string" ? Buffer.from(str).toString("base64") : str.toString("base64");
  return base64.replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
}

/**
 * Decodes base64url string to standard UTF-8 string.
 */
function fromBase64url(str: string): string {
  let base64 = str.replace(/-/g, "+").replace(/_/g, "/");
  while (base64.length % 4) {
    base64 += "=";
  }
  return Buffer.from(base64, "base64").toString("utf8");
}

/**
 * Securely hashes a plain text password using scrypt.
 * Returns a concatenated string format: `salt:derivedKey`
 */
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16).toString("hex");
  const derivedKey = (await scryptAsync(password, salt, 64)) as Buffer;
  return `${salt}:${derivedKey.toString("hex")}`;
}

/**
 * Verifies a password against an scrypt hash using timing-safe comparisons.
 */
export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  const [salt, key] = hash.split(":");
  if (!salt || !key) return false;
  
  try {
    const derivedKey = (await scryptAsync(password, salt, 64)) as Buffer;
    const keyBuffer = Buffer.from(key, "hex");
    return timingSafeEqual(derivedKey, keyBuffer);
  } catch {
    return false;
  }
}

/**
 * Generates an HMAC-SHA256 signed JWT token.
 */
export function generateToken(payload: object, secret: string, expiresInSeconds = 86400): string {
  const header = { alg: "HS256", typ: "JWT" };
  const iat = Math.floor(Date.now() / 1000);
  const exp = iat + expiresInSeconds;

  const fullPayload = { ...payload, iat, exp };

  const encodedHeader = base64url(JSON.stringify(header));
  const encodedPayload = base64url(JSON.stringify(fullPayload));

  const signatureInput = `${encodedHeader}.${encodedPayload}`;
  const signature = createHmac("sha256", secret).update(signatureInput).digest();
  const encodedSignature = base64url(signature);

  return `${encodedHeader}.${encodedPayload}.${encodedSignature}`;
}

/**
 * Verifies an HMAC-SHA256 signature and parses token payload claims, checking expiration constraints.
 */
export function verifyToken<T>(token: string, secret: string): T | null {
  try {
    const parts = token.split(".");
    if (parts.length !== 3) return null;

    const [encodedHeader, encodedPayload, encodedSignature] = parts;
    const signatureInput = `${encodedHeader}.${encodedPayload}`;

    const expectedSignature = createHmac("sha256", secret).update(signatureInput).digest();
    const expectedEncodedSignature = base64url(expectedSignature);

    // Constant-time signature comparison to prevent timing side-channel attacks
    const sigBuffer = Buffer.from(encodedSignature);
    const expectedSigBuffer = Buffer.from(expectedEncodedSignature);
    if (sigBuffer.length !== expectedSigBuffer.length || !timingSafeEqual(sigBuffer, expectedSigBuffer)) {
      return null;
    }

    const payloadStr = fromBase64url(encodedPayload);
    const payload = JSON.parse(payloadStr);

    const nowSeconds = Math.floor(Date.now() / 1000);
    if (payload.exp && nowSeconds > payload.exp) {
      return null; // Expired
    }

    return payload as T;
  } catch {
    return null;
  }
}
