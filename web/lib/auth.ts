import { randomBytes, randomUUID, scrypt as nodeScrypt, createHash, timingSafeEqual, createCipheriv, createDecipheriv } from "node:crypto";
import type { UserRecord } from "./types";
import { ensureSchema, query } from "./db";

const SESSION_COOKIE = "specter_session";
const SESSION_DAYS = 30;
function hash(value: string) { return createHash("sha256").update(value).digest("hex"); }
function apiKeyEncryptionKey() {
  const key = Buffer.from(process.env.SPECTER_API_KEY_ENCRYPTION_KEY ?? "", "base64url");
  if (key.length !== 32) throw new Error("SPECTER_API_KEY_ENCRYPTION_KEY must decode to 32 bytes.");
  return key;
}
function encryptApiKey(value: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", apiKeyEncryptionKey(), iv);
  const ciphertext = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return `v1.${iv.toString("base64url")}.${cipher.getAuthTag().toString("base64url")}.${ciphertext.toString("base64url")}`;
}
function decryptApiKey(value: string) {
  const [version, iv, tag, ciphertext] = value.split(".");
  if (version !== "v1" || !iv || !tag || !ciphertext) throw new Error("Stored API key has an unsupported format.");
  const decipher = createDecipheriv("aes-256-gcm", apiKeyEncryptionKey(), Buffer.from(iv, "base64url"));
  decipher.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([decipher.update(Buffer.from(ciphertext, "base64url")), decipher.final()]).toString("utf8");
}
function scrypt(password: string, salt: Buffer) {
  return new Promise<Buffer>((resolve, reject) => nodeScrypt(password, salt, 64, (error, key) => error ? reject(error) : resolve(key as Buffer)));
}
async function makePasswordHash(password: string) {
  const salt = randomBytes(16);
  return `scrypt:${salt.toString("hex")}:${(await scrypt(password, salt)).toString("hex")}`;
}
async function verifyPassword(password: string, stored: string) {
  const [kind, saltHex, keyHex] = stored.split(":");
  if (kind !== "scrypt" || !saltHex || !keyHex) return false;
  const expected = Buffer.from(keyHex, "hex");
  const actual = await scrypt(password, Buffer.from(saltHex, "hex"));
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

export async function createAccount(email: string, password: string) {
  await ensureSchema();
  const userId = randomUUID();
  const result = await query<UserRecord>(
    "INSERT INTO users(user_id, email, password_hash) VALUES ($1, $2, $3) RETURNING user_id, email",
    [userId, email, await makePasswordHash(password)],
  );
  return result.rows[0];
}

export async function signIn(email: string, password: string) {
  await ensureSchema();
  const result = await query<UserRecord & { password_hash: string }>("SELECT user_id, email, password_hash FROM users WHERE email = $1", [email]);
  const user = result.rows[0];
  if (!user || !(await verifyPassword(password, user.password_hash))) return null;
  return { user_id: user.user_id, email: user.email };
}

export async function createSession(userId: string) {
  await ensureSchema();
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000);
  await query("INSERT INTO auth_sessions(session_hash, user_id, expires_at) VALUES ($1, $2, $3)", [hash(token), userId, expiresAt]);
  return { token, expiresAt };
}

export async function getSessionUser(request: Request): Promise<UserRecord | null> {
  await ensureSchema();
  const cookie = request.headers.get("cookie")?.split(";").map((part) => part.trim()).find((part) => part.startsWith(`${SESSION_COOKIE}=`));
  const token = cookie?.slice(SESSION_COOKIE.length + 1);
  if (!token) return null;
  const result = await query<UserRecord>(
    "SELECT u.user_id, u.email FROM auth_sessions s JOIN users u USING (user_id) WHERE s.session_hash = $1 AND s.expires_at > now()",
    [hash(decodeURIComponent(token))],
  );
  return result.rows[0] ?? null;
}

export async function deleteSession(request: Request) {
  await ensureSchema();
  const cookie = request.headers.get("cookie")?.split(";").map((part) => part.trim()).find((part) => part.startsWith(`${SESSION_COOKIE}=`));
  const token = cookie?.slice(SESSION_COOKIE.length + 1);
  if (token) await query("DELETE FROM auth_sessions WHERE session_hash = $1", [hash(decodeURIComponent(token))]);
}

export async function getApiKeyUser(request: Request): Promise<UserRecord | null> {
  await ensureSchema();
  const authorization = request.headers.get("authorization") ?? "";
  const token = authorization.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token) return null;
  const result = await query<UserRecord>("SELECT u.user_id, u.email FROM api_keys k JOIN users u USING (user_id) WHERE k.key_hash = $1", [hash(token)]);
  return result.rows[0] ?? null;
}

export async function getApiKeyStatus(userId: string) {
  await ensureSchema();
  const result = await query<{ created_at: string; encrypted_key: string | null }>("SELECT created_at, encrypted_key FROM api_keys WHERE user_id = $1", [userId]);
  const row = result.rows[0];
  return row ? { created_at: row.created_at, key: row.encrypted_key ? decryptApiKey(row.encrypted_key) : null } : null;
}

export async function createApiKey(userId: string) {
  await ensureSchema();
  const token = `sp_live_${randomBytes(32).toString("base64url")}`;
  const result = await query<{ created_at: string }>(
    `INSERT INTO api_keys(user_id, key_hash, encrypted_key, created_at) VALUES ($1, $2, $3, now())
     ON CONFLICT(user_id) DO UPDATE SET key_hash = EXCLUDED.key_hash, encrypted_key = EXCLUDED.encrypted_key, created_at = now()
     WHERE api_keys.encrypted_key IS NULL RETURNING created_at`,
    [userId, hash(token), encryptApiKey(token)],
  );
  if (!result.rows[0]) return null;
  return { token, createdAt: result.rows[0].created_at };
}

export async function revokeApiKey(userId: string) {
  await ensureSchema();
  await query("DELETE FROM api_keys WHERE user_id = $1", [userId]);
}

export function sessionCookie(token: string, expiresAt: Date) {
  return `${SESSION_COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Expires=${expiresAt.toUTCString()}${process.env.NODE_ENV === "production" ? "; Secure" : ""}`;
}

export function clearedSessionCookie() {
  return `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${process.env.NODE_ENV === "production" ? "; Secure" : ""}`;
}
