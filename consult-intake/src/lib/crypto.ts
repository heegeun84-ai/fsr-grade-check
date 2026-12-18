import { createCipheriv, createDecipheriv, createHmac, hkdfSync, randomBytes, timingSafeEqual } from "node:crypto";

const PREFIX = "v1:";

function masterKey(): Buffer {
  const b64 = process.env.ENCRYPTION_KEY;
  if (!b64) throw new Error("ENCRYPTION_KEY 환경변수가 설정되지 않았습니다.");
  const key = Buffer.from(b64, "base64");
  if (key.length !== 32) throw new Error("ENCRYPTION_KEY는 32바이트(base64) 값이어야 합니다.");
  return key;
}

function subKey(info: string): Buffer {
  return Buffer.from(hkdfSync("sha256", masterKey(), Buffer.alloc(0), info, 32));
}

/** AES-256-GCM. aad(레코드 id + 필드 키)를 묶어 다른 칸으로 옮겨 붙이는 것을 막는다. */
export function encrypt(plaintext: string, aad: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", subKey("field-encryption"), iv);
  cipher.setAAD(Buffer.from(aad, "utf8"));
  const ct = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return PREFIX + Buffer.concat([iv, tag, ct]).toString("base64url");
}

export function decrypt(token: string, aad: string): string {
  if (!token.startsWith(PREFIX)) throw new Error("알 수 없는 암호문 형식");
  const buf = Buffer.from(token.slice(PREFIX.length), "base64url");
  const iv = buf.subarray(0, 12);
  const tag = buf.subarray(12, 28);
  const ct = buf.subarray(28);
  const decipher = createDecipheriv("aes-256-gcm", subKey("field-encryption"), iv);
  decipher.setAAD(Buffer.from(aad, "utf8"));
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ct), decipher.final()]).toString("utf8");
}

/** 추측 불가능한 링크 토큰: 256비트 랜덤 → base64url 43자 */
export function newToken(): string {
  return randomBytes(32).toString("base64url");
}

export const TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;

/** 저장소에는 토큰 원문이 아니라 HMAC만 저장한다(시트가 유출돼도 링크를 복원할 수 없음). */
export function hashToken(token: string): string {
  return createHmac("sha256", subKey("link-token")).update(token).digest("hex");
}

/** AI 요약 시트용 식별자: 요청 id에서 HMAC으로 만든다(시트만으로는 요청과 연결 불가, 파기 시 같은 값으로 찾아 삭제). */
export function aiSummaryId(requestId: string): string {
  return "S-" + createHmac("sha256", subKey("ai-summary-id")).update(requestId).digest("hex").slice(0, 16);
}

export function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && timingSafeEqual(ab, bb);
}

export function newId(): string {
  return randomBytes(6).toString("hex");
}

export function sha256Hex(s: string): string {
  return createHmac("sha256", "consent-text").update(s).digest("hex");
}
