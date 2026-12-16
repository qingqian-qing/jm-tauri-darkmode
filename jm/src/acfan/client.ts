import CryptoJS from "crypto-js";

/**
 * Minimal AcFan (PicaV) client.
 *
 * The AcFan API signs every request with custom headers and encrypts part of
 * the response. A WebView fetch to those custom headers triggers a CORS
 * preflight the API rejects, so the actual HTTP call goes through the Rust
 * `acfan_http` command; all protocol/crypto work stays here in TypeScript.
 */

const APP_VERSION = "2.0.0";
const USER_MARK = "xhp";
const SENSITIVE_SECRET = "aB3!k9$zL2@mQ8#xV5^nY7*pW1(jH4&";
const DEFAULT_BASE = "https://ach5wathf0f.fzce44pz.work";
const FALLBACK_IMAGE_HOST = "https://3h3ra8ruza22.xszc666.com";
const DEVICE_STORAGE_KEY = "jm_acfan_device_id";
const SID_STORAGE_KEY = "jm_acfan_sid";
const TOKEN_STORAGE_KEY = "jm_acfan_token";
const ACCOUNT_STORAGE_KEY = "jm_acfan_account";
const SIGN_KEY_STORAGE_KEY = "jm_acfan_sign_key";

export const ACFAN_IMAGE_XOR_KEY = "2020-zq3-888";

type Json = Record<string, unknown>;
type AcfanHttpResponse = {
  status: number;
  headers: Record<string, string>;
  body: string;
};

export type AcfanPayload = {
  value: any;
  domain: string | null;
  authImageCdn: string | null;
};

export class AcfanError extends Error {
  code?: number;
  constructor(message: string, code?: number) {
    super(message);
    this.name = "AcfanError";
    this.code = code;
  }
}

let baseUrl: string | null = null;
let baseFetchedAt = 0;
let deviceId = "";
let requestSid = "";
let accessToken = "";
let accountName = "";
let signKey = "";
let signKeyAt = 0;
let signKeyToken = "";
let timeOffsetMs = 0;
let timeOffsetAt = 0;
let guestPromise: Promise<void> | null = null;
let pendingTimeSync: Promise<void> | null = null;

function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

function randomBytes(count: number): Uint8Array {
  const bytes = new Uint8Array(count);
  if (typeof crypto !== "undefined" && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < count; i += 1) bytes[i] = Math.floor(Math.random() * 256);
  }
  return bytes;
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

function randomHex(byteCount: number): string {
  return bytesToHex(randomBytes(byteCount));
}

function createDeviceId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `h5_${crypto.randomUUID().replace(/-/g, "")}`.slice(0, 32);
  }
  return `h5_${randomHex(16)}`.slice(0, 32);
}

function readStored(key: string): string {
  try {
    return localStorage.getItem(key) ?? "";
  } catch {
    return "";
  }
}

function writeStored(key: string, value: string): void {
  try {
    if (value) localStorage.setItem(key, value);
    else localStorage.removeItem(key);
  } catch {
    // ignore
  }
}

function initSessionIdentity(): void {
  if (deviceId) return;
  deviceId = readStored(DEVICE_STORAGE_KEY);
  if (!deviceId) {
    deviceId = createDeviceId();
    writeStored(DEVICE_STORAGE_KEY, deviceId);
  }
  requestSid = readStored(SID_STORAGE_KEY);
  if (!requestSid) {
    requestSid = randomHex(16);
    writeStored(SID_STORAGE_KEY, requestSid);
  }
  accessToken = readStored(TOKEN_STORAGE_KEY);
  accountName = readStored(ACCOUNT_STORAGE_KEY);
  signKey = readStored(SIGN_KEY_STORAGE_KEY);
}

function bytesToBase64(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 1) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

function base64ToBytes(value: string): Uint8Array {
  const bin = atob(value);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i);
  return out;
}

function stableJson(value: unknown): string {
  if (value === null || value === undefined) return JSON.stringify(value ?? "");
  if (typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableJson).join(",")}]`;
  const object = value as Json;
  return `{${Object.keys(object)
    .sort()
    .map((key) => `${JSON.stringify(key)}:${stableJson(object[key])}`)
    .join(",")}}`;
}

async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return bytesToHex(new Uint8Array(digest));
}

async function hmacSha256Hex(keyText: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(keyText),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(message));
  return bytesToHex(new Uint8Array(signature));
}

async function importRsaPublicKey(pem: string): Promise<CryptoKey> {
  const body = pem
    .replace(/-----BEGIN PUBLIC KEY-----/g, "")
    .replace(/-----END PUBLIC KEY-----/g, "")
    .replace(/\s+/g, "");
  const der = base64ToBytes(body);
  return crypto.subtle.importKey(
    "spki",
    der,
    { name: "RSA-OAEP", hash: "SHA-256" },
    false,
    ["encrypt"],
  );
}

async function encryptParameters(
  parameters: Record<string, unknown>,
  publicKeyPem: string,
): Promise<Record<string, string>> {
  const symmetricKey = randomBytes(32);
  const nonce = randomBytes(12);
  const plaintext = new TextEncoder().encode(JSON.stringify(parameters));
  const aesKey = await crypto.subtle.importKey(
    "raw",
    symmetricKey,
    { name: "AES-GCM" },
    false,
    ["encrypt"],
  );
  const encrypted = new Uint8Array(
    await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce, tagLength: 128 }, aesKey, plaintext),
  );
  const rsaKey = await importRsaPublicKey(publicKeyPem);
  const encryptedKey = new Uint8Array(
    await crypto.subtle.encrypt({ name: "RSA-OAEP" }, rsaKey, symmetricKey),
  );
  return {
    encryptedKey: bytesToBase64(encryptedKey),
    iv: bytesToBase64(nonce),
    encryptedData: bytesToBase64(encrypted),
  };
}

function aesEcbDecrypt(encrypted: string, keyText: string): string {
  try {
    const cipherParams = CryptoJS.lib.CipherParams.create({
      ciphertext: CryptoJS.enc.Base64.parse(encrypted),
    });
    return CryptoJS.AES.decrypt(cipherParams, CryptoJS.enc.Utf8.parse(keyText), {
      mode: CryptoJS.mode.ECB,
      padding: CryptoJS.pad.Pkcs7,
    }).toString(CryptoJS.enc.Utf8);
  } catch {
    return "";
  }
}

function decryptTravelerResponse(
  encrypted: string,
  travelerKey: string,
  timestamp: string,
): unknown {
  const numeric = Number(timestamp);
  const starts: number[] = [];
  if (Number.isFinite(numeric)) starts.push(numeric % 8);
  for (let i = 0; i <= travelerKey.length - 16; i += 1) starts.push(i);
  const seen = new Set<number>();
  let plain = "";
  for (const start of starts) {
    if (seen.has(start)) continue;
    seen.add(start);
    if (start < 0 || start + 16 > travelerKey.length) continue;
    const key = travelerKey
      .slice(start, start + 16)
      .split("")
      .reverse()
      .join("");
    const text = aesEcbDecrypt(encrypted, key);
    if (!text) continue;
    try {
      return JSON.parse(text);
    } catch {
      if (!plain) plain = text;
    }
  }
  if (plain) {
    try {
      return JSON.parse(plain);
    } catch {
      return plain;
    }
  }
  throw new AcfanError("响应解码失败");
}

function decryptTokenResponse(encrypted: string, token: string): unknown {
  if (!token || token.length < 18) throw new AcfanError("缺少会话密钥，请重新建立会话");
  const key = token.slice(2, 18);
  const cipherParams = CryptoJS.lib.CipherParams.create({
    ciphertext: CryptoJS.enc.Base64.parse(encrypted),
  });
  const text = CryptoJS.AES.decrypt(cipherParams, CryptoJS.enc.Utf8.parse(key), {
    iv: CryptoJS.enc.Utf8.parse(key),
    mode: CryptoJS.mode.CBC,
    padding: CryptoJS.pad.Pkcs7,
  }).toString(CryptoJS.enc.Utf8);
  if (!text) throw new AcfanError("响应解密失败，请重新登录");
  return JSON.parse(text);
}

function accessTokenIn(value: unknown, depth = 0): string | null {
  if (depth > 6 || !value || typeof value !== "object") return null;
  if (Array.isArray(value)) {
    for (const item of value) {
      const token = accessTokenIn(item, depth + 1);
      if (token) return token;
    }
    return null;
  }
  const object = value as Json;
  for (const key of ["token", "accessToken", "access_token", "authorization", "aut"]) {
    const candidate = object[key];
    if (typeof candidate === "string" && candidate.trim()) return candidate.trim();
  }
  for (const key of Object.keys(object)) {
    const token = accessTokenIn(object[key], depth + 1);
    if (token) return token;
  }
  return null;
}

function firstString(value: unknown, keys: string[], depth = 0): string {
  if (depth > 5 || !value || typeof value !== "object") return "";
  if (Array.isArray(value)) {
    for (const item of value) {
      const found = firstString(item, keys, depth + 1);
      if (found) return found;
    }
    return "";
  }
  const object = value as Json;
  for (const key of keys) {
    const candidate = object[key];
    if (typeof candidate === "string" && candidate.trim()) return candidate.trim();
  }
  return "";
}

function domainFrom(value: unknown, depth = 0): string | null {
  if (depth > 3 || !value || typeof value !== "object") return null;
  if (Array.isArray(value)) return null;
  const object = value as Json;
  for (const key of ["domain", "imgDomain", "imageDomain"]) {
    const candidate = object[key];
    if (typeof candidate === "string" && candidate.trim()) return candidate.trim();
  }
  for (const key of ["data", "result"]) {
    const nested = domainFrom(object[key], depth + 1);
    if (nested) return nested;
  }
  return null;
}

function authImageCdnFrom(value: unknown, depth = 0): string | null {
  if (depth > 3 || !value || typeof value !== "object") return null;
  if (Array.isArray(value)) return null;
  const object = value as Json;
  const candidate = object.authImageCdn;
  if (typeof candidate === "string" && candidate.trim()) return candidate.trim();
  for (const key of ["data", "result"]) {
    const nested = authImageCdnFrom(object[key], depth + 1);
    if (nested) return nested;
  }
  return null;
}

function normalizePayload(
  value: unknown,
  fallbackDomain: string | null,
  fallbackAuthCdn: string | null,
): AcfanPayload {
  const domain = domainFrom(value) ?? fallbackDomain;
  const authImageCdn = authImageCdnFrom(value) ?? fallbackAuthCdn;
  if (value && typeof value === "object" && !Array.isArray(value)) {
    const object = value as Json;
    const hasEnvelopeField = Object.prototype.hasOwnProperty.call(object, "code")
      || Object.prototype.hasOwnProperty.call(object, "status");
    const hasDomainField = Object.prototype.hasOwnProperty.call(object, "domain")
      || Object.prototype.hasOwnProperty.call(object, "imgDomain")
      || Object.prototype.hasOwnProperty.call(object, "imageDomain");
    const hasBody = object.data !== undefined || object.result !== undefined;
    if (hasBody && (hasEnvelopeField || hasDomainField)) {
      const nested = object.data !== undefined ? object.data : object.result;
      return { value: nested, domain, authImageCdn };
    }
  }
  return { value, domain, authImageCdn };
}

function parseResponse(
  root: unknown,
  travelerKey: string | undefined,
  timestamp: string,
): AcfanPayload {
  if (!root || typeof root !== "object") throw new AcfanError("响应格式错误");
  const object = root as Json;
  const code = typeof object.code === "number" ? object.code : Number(object.code);
  if (Number.isFinite(code) && code !== 0 && code !== 200) {
    const message = String(object.msg ?? object.message ?? object.error ?? `请求失败（${code}）`);
    throw new AcfanError(message, code);
  }
  const rootDomain = firstString(object, ["domain", "imgDomain", "imageDomain"]) || null;
  const rootAuthCdn = firstString(object, ["authImageCdn"]) || null;
  if (travelerKey && typeof object.data === "string") {
    const value = decryptTravelerResponse(object.data, travelerKey, timestamp);
    return normalizePayload(value, rootDomain, rootAuthCdn);
  }
  const dataObject = object.data && typeof object.data === "object" && !Array.isArray(object.data)
    ? (object.data as Json)
    : null;
  const encrypted = typeof object.encData === "string"
    ? object.encData
    : typeof dataObject?.encData === "string"
      ? (dataObject.encData as string)
      : "";
  if (encrypted) {
    const value = decryptTokenResponse(encrypted, accessToken);
    return normalizePayload(value, rootDomain, rootAuthCdn);
  }
  const value = object.data !== undefined ? object.data : object.result !== undefined ? object.result : object;
  return normalizePayload(value, rootDomain, rootAuthCdn);
}

function normalizeBase(text: string): string {
  let raw = text.trim();
  if (!raw) return DEFAULT_BASE;
  if (raw.startsWith("//")) raw = `https:${raw}`;
  if (!raw.includes("://")) raw = `https://${raw}`;
  try {
    const url = new URL(raw);
    return `${url.protocol}//${url.host}`;
  } catch {
    return DEFAULT_BASE;
  }
}

function remarkDomain(payload: unknown, remark: string): string | null {
  const stack: unknown[] = [payload];
  let depth = 0;
  while (stack.length && depth < 5000) {
    depth += 1;
    const item = stack.pop();
    if (!item || typeof item !== "object") continue;
    if (Array.isArray(item)) {
      for (const child of item) stack.push(child);
      continue;
    }
    const object = item as Json;
    const currentRemark = typeof object.remark === "string" ? object.remark.trim() : "";
    const currentDomain = typeof object.domain === "string" ? object.domain.trim() : "";
    if (currentRemark === remark && currentDomain) return currentDomain;
    for (const key of Object.keys(object)) {
      const child = object[key];
      if (child && typeof child === "object") stack.push(child);
    }
  }
  return null;
}

async function rawHttp(
  method: string,
  url: string,
  headers: Record<string, string>,
  body?: string,
): Promise<AcfanHttpResponse> {
  if (isTauriRuntime()) {
    const { invoke } = await import("@tauri-apps/api/core");
    return invoke<AcfanHttpResponse>("acfan_http", {
      method,
      url,
      headers,
      body: body ?? null,
    });
  }
  const response = await fetch(url, { method, headers, body });
  const responseHeaders: Record<string, string> = {};
  response.headers.forEach((value, key) => {
    responseHeaders[key.toLowerCase()] = value;
  });
  return { status: response.status, headers: responseHeaders, body: await response.text() };
}

let discovery: Promise<string> | undefined;
function discoverBase(): Promise<string> {
  return discovery ??= resolveBase().finally(() => { discovery = undefined; });
}

async function resolveBase(): Promise<string> {
  if (baseUrl && Date.now() - baseFetchedAt < 30 * 60 * 1000) return baseUrl;
  let discovered: string | null = null;
  try {
    const landing = await rawHttp("GET", "https://acfan.com", {
      Accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.8",
      "User-Agent": "Mozilla/5.0",
    });
    let landingUrl = "";
    const location = landing.headers.location ?? "";
    if (location) {
      landingUrl = location;
    } else {
      const match = landing.body.match(
        /(?:document|window)\s*\.\s*location(?:\s*\.\s*href)?\s*=\s*['"]([^'"]+)['"]/i,
      );
      if (match) landingUrl = match[1];
    }
    if (!landingUrl) {
      const textMatch = landing.body.match(/https?:\/\/[a-zA-Z0-9.-]+\.work[^\s'"<>]*/);
      if (textMatch) landingUrl = textMatch[0];
    }
    if (landingUrl) {
      const work = new URL(landingUrl);
      if (work.hostname.endsWith(".work")) {
        const listUrl = `${work.protocol}//${work.host}/web/new/address/api/list`;
        const list = await rawHttp("GET", listUrl, {
          Accept: "application/json, text/plain;q=0.9, */*;q=0.8",
          "User-Agent": "Mozilla/5.0",
        });
        try {
          const json = JSON.parse(list.body);
          const domain = remarkDomain(json, "在线H5观看");
          if (domain) discovered = normalizeBase(domain);
        } catch {
          // ignore
        }
      }
    }
  } catch {
    // Use the last known working base below.
  }
  baseUrl = discovered || DEFAULT_BASE;
  baseFetchedAt = Date.now();
  return baseUrl;
}

async function buildHeaders(
  method: string,
  path: string,
  includeAuth: boolean,
  bodyText?: string,
): Promise<{ headers: Record<string, string>; timestamp: string }> {
  initSessionIdentity();
  const timestamp = String(Date.now());
  const signature = CryptoJS.MD5(timestamp.slice(3, 8)).toString();
  const headers: Record<string, string> = {
    Accept: "application/json",
    "Content-Type": "application/json;charset=UTF-8",
    t: timestamp,
    s: signature,
    "User-Mark": USER_MARK,
    deviceId,
    device: "PC",
    clientType: "h5",
    appVersion: APP_VERSION,
    hr: `ver=${APP_VERSION}`,
    sid: requestSid,
  };
  if (includeAuth && accessToken) headers.aut = accessToken;
  if (bodyText !== undefined) {
    const bodyHash = await sha256Hex(bodyText);
    const nonce = crypto.randomUUID
      ? crypto.randomUUID().toLowerCase()
      : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const sensitiveTimestamp = String(Date.now());
    const canonicalPath = `/api/${path.replace(/^\/+/, "")}`;
    const signatureSource = [
      method.toUpperCase(),
      canonicalPath,
      sensitiveTimestamp,
      nonce,
      bodyHash,
      SENSITIVE_SECRET,
    ].join(" ");
    headers["X-Sensitive-Action"] = "1";
    headers["X-Request-Timestamp"] = sensitiveTimestamp;
    headers["X-Request-Nonce"] = nonce;
    headers["X-Request-Body-SHA256"] = bodyHash;
    headers["X-Request-Signature"] = await sha256Hex(signatureSource);
  }
  return { headers, timestamp };
}

type SendOptions = {
  method?: "GET" | "POST";
  query?: Record<string, string | number | undefined>;
  body?: unknown;
  auth?: boolean;
  includeAuthHeader?: boolean;
  isSensitive?: boolean;
  travelerKey?: string;
  noRetry?: boolean;
  attempt?: number;
};

async function send(path: string, options: SendOptions = {}): Promise<AcfanPayload> {
  const method = options.method ?? "GET";
  const needsAuth = options.auth !== false;
  if (needsAuth && !accessToken) {
    await ensureGuestSession();
  }
  const base = await discoverBase();
  const query: Record<string, string> = {};
  if (options.query) {
    for (const [key, value] of Object.entries(options.query)) {
      if (value !== undefined) query[key] = String(value);
    }
  }
  if (method === "GET") query._t = String(Date.now());
  const queryText = Object.keys(query)
    .sort()
    .map((key) => `${encodeURIComponent(key)}=${encodeURIComponent(query[key])}`)
    .join("&");
  const url = `${base}/api/${path.replace(/^\/+/, "")}${queryText ? `?${queryText}` : ""}`;
  const bodyText = options.body !== undefined
    ? (typeof options.body === "string" ? options.body : stableJson(options.body))
    : undefined;
  const { headers, timestamp } = await buildHeaders(
    method,
    path,
    needsAuth || Boolean(options.includeAuthHeader),
    options.isSensitive ? bodyText : undefined,
  );
  const attempt = options.attempt ?? 0;
  let response: AcfanHttpResponse;
  try {
    response = await rawHttp(method, url, headers, bodyText);
    if ([408, 502, 503, 504].includes(response.status)) throw new Error("transient");
  } catch {
    // Rebuild the timestamp and signature, but never replay a write.
    if (method === "GET" && attempt < 2 && (!headers.aut || headers.aut === accessToken)) {
      await new Promise(resolve => setTimeout(resolve, attempt ? 800 : 250));
      if (headers.aut && headers.aut !== accessToken) throw new AcfanError("账号已切换");
      return send(path, { ...options, attempt: attempt + 1 });
    }
    throw new AcfanError(method === "GET" ? "连接 AcFan 失败，请检查网络后重试。" : "连接中断，请先确认操作是否成功。");
  }
  if (headers.aut && headers.aut !== accessToken) throw new AcfanError("会话已更新，请重试。");
  const refreshHeader = response.headers["refresh-authorization"];
  if (response.status === 301 && refreshHeader) {
    accessToken = refreshHeader.trim();
    writeStored(TOKEN_STORAGE_KEY, accessToken);
    if (!options.noRetry) {
      return send(path, { ...options, noRetry: true });
    }
  }
  let root: unknown;
  try {
    root = JSON.parse(response.body);
  } catch {
    throw new AcfanError(`接口返回了无法解析的内容（HTTP ${response.status}）`);
  }
  if (response.status < 200 || response.status >= 300) {
    const object = root as Json;
    const message = String(object?.msg ?? object?.message ?? `请求失败（HTTP ${response.status}）`);
    const code = Number(object?.code);
    if ((code === 1001 || code === 1003) && needsAuth && !options.noRetry) {
      invalidateSession();
      await ensureGuestSession();
      return send(path, { ...options, noRetry: true });
    }
    throw new AcfanError(message, Number.isFinite(code) ? code : undefined);
  }
  try {
    return parseResponse(root, options.travelerKey, timestamp);
  } catch (error) {
    if (error instanceof AcfanError && (error.code === 1001 || error.code === 1003) && needsAuth && !options.noRetry) {
      invalidateSession();
      await ensureGuestSession();
      return send(path, { ...options, noRetry: true });
    }
    throw error;
  }
}

function invalidateSession(): void {
  accessToken = "";
  accountName = "";
  signKey = "";
  signKeyAt = 0;
  signKeyToken = "";
  writeStored(TOKEN_STORAGE_KEY, "");
  writeStored(ACCOUNT_STORAGE_KEY, "");
  writeStored(SIGN_KEY_STORAGE_KEY, "");
}

async function createGuestSession(): Promise<void> {
  const publicKeyPayload = await send("user/public-key/v1", { auth: false });
  const publicKey = firstString(publicKeyPayload.value, ["publicKey", "public_key"]);
  if (!publicKey) throw new AcfanError("获取平台公钥失败");
  const travelerKey = randomHex(12);
  const encryptedBody = await encryptParameters(
    { projectType: 1, code: "{}", deviceId },
    publicKey,
  );
  const response = await send(`user/traveler/${travelerKey}/login/v1`, {
    method: "POST",
    body: encryptedBody,
    auth: false,
    isSensitive: true,
    travelerKey,
  });
  const token = accessTokenIn(response.value) ?? accessTokenIn((response.value as Json)?.token ? response.value : null);
  if (!token) {
    throw new AcfanError("AcFan 游客会话暂时不可用（服务器返回空会话）");
  }
  accessToken = token;
  const loginValue = response.value && typeof response.value === "object" ? (response.value as Json) : null;
  const loginSignKey = loginValue?.signKey;
  if (typeof loginSignKey === "string" && loginSignKey) {
    signKey = loginSignKey;
    signKeyAt = Date.now();
    signKeyToken = accessToken;
  }
  writeStored(TOKEN_STORAGE_KEY, accessToken);
}

async function ensureGuestSession(): Promise<void> {
  if (accessToken) return;
  if (!guestPromise) {
    guestPromise = createGuestSession().finally(() => {
      guestPromise = null;
    });
  }
  await guestPromise;
  initSessionIdentity();
}

export async function acfanRequest(
  path: string,
  options: {
    method?: "GET" | "POST";
    query?: Record<string, string | number | undefined>;
    body?: unknown;
    auth?: boolean;
  } = {},
): Promise<AcfanPayload> {
  initSessionIdentity();
  return send(path, { ...options, isSensitive: options.method === "POST" });
}

export async function acfanLogin(accountInput: string, password: string): Promise<string> {
  initSessionIdentity();
  const account = accountInput.trim();
  if (!/^[A-Za-z0-9]{6,12}$/.test(account)) {
    throw new AcfanError("账号需为 6–12 位英文字母或数字");
  }
  if (password.length < 6 || password.length > 20) {
    throw new AcfanError("密码需为 6–20 位");
  }
  const publicKeyPayload = await send("user/public-key/v1", { auth: false });
  const publicKey = firstString(publicKeyPayload.value, ["publicKey", "public_key"]);
  if (!publicKey) throw new AcfanError("获取平台公钥失败");
  const encryptedBody = await encryptParameters({ account, password }, publicKey);
  // A guest token may exist already; the account login endpoint still uses it
  // for compatibility. If it fails with 1001 we clear it and retry.
  try {
    const response = await send("user/account/login/v2", {
      method: "POST",
      body: encryptedBody,
      auth: false,
      includeAuthHeader: Boolean(accessToken),
      isSensitive: true,
    });
    const token = accessTokenIn(response.value);
    if (!token) throw new AcfanError("登录失败：服务器未返回会话");
    accessToken = token;
    accountName = account;
    const value = response.value && typeof response.value === "object" ? (response.value as Json) : null;
    if (typeof value?.signKey === "string" && value.signKey) {
      signKey = value.signKey;
      signKeyAt = Date.now();
      signKeyToken = accessToken;
      writeStored(SIGN_KEY_STORAGE_KEY, signKey);
    }
    writeStored(TOKEN_STORAGE_KEY, accessToken);
    writeStored(ACCOUNT_STORAGE_KEY, accountName);
    return accountName;
  } catch (error) {
    if (error instanceof AcfanError) throw error;
    throw new AcfanError("登录失败，请检查账号密码或网络");
  }
}

export async function acfanRegister(accountInput: string, password: string): Promise<string> {
  initSessionIdentity();
  const account = accountInput.trim();
  if (!/^[A-Za-z0-9]{6,12}$/.test(account)) {
    throw new AcfanError("账号需为 6–12 位英文字母或数字");
  }
  if (password.length < 6 || password.length > 20) {
    throw new AcfanError("密码需为 6–20 位");
  }
  const publicKeyPayload = await send("user/public-key/v1", { auth: false });
  const publicKey = firstString(publicKeyPayload.value, ["publicKey", "public_key"]);
  if (!publicKey) throw new AcfanError("获取平台公钥失败");
  const encryptedBody = await encryptParameters({ account, password }, publicKey);
  let hasGuest = Boolean(accessToken);
  if (!hasGuest) {
    try {
      await ensureGuestSession();
      hasGuest = Boolean(accessToken);
    } catch {
      // Public registration still works without a guest session.
    }
  }
  const path = hasGuest ? "user/register/v2" : "user/public/register/v2";
  const response = await send(path, {
    method: "POST",
    body: encryptedBody,
    auth: hasGuest,
    includeAuthHeader: hasGuest,
    isSensitive: true,
  });
  const token = accessTokenIn(response.value);
  if (token) {
    accessToken = token;
    accountName = account;
    const value = response.value && typeof response.value === "object" ? (response.value as Json) : null;
    if (typeof value?.signKey === "string" && value.signKey) {
      signKey = value.signKey;
      signKeyAt = Date.now();
      signKeyToken = accessToken;
      writeStored(SIGN_KEY_STORAGE_KEY, signKey);
    }
    writeStored(TOKEN_STORAGE_KEY, accessToken);
    writeStored(ACCOUNT_STORAGE_KEY, accountName);
    return accountName;
  }
  // Some server versions return an empty success payload after registration;
  // log in with the same credentials to obtain the session.
  return acfanLogin(account, password);
}

export function acfanLogout(): void {
  invalidateSession();
  baseUrl = null;
  baseFetchedAt = 0;
}

export function acfanMe(): { account: string; loggedIn: boolean } {
  initSessionIdentity();
  return { account: accountName, loggedIn: Boolean(accountName && accessToken) };
}

async function syncServerTime(force = false): Promise<void> {
  if (!force && timeOffsetAt > 0 && Date.now() - timeOffsetAt < 10 * 60 * 1000) return;
  if (pendingTimeSync) {
    await pendingTimeSync;
    return;
  }
  pendingTimeSync = (async () => {
    try {
      const payload = await acfanRequest("v2/m3u8/play/time", { auth: true });
      const value = payload.value as Json | null;
      const serverMs = Number(value?.unixMilliseconds) || Number(value?.unixSeconds) * 1000;
      if (Number.isFinite(serverMs) && serverMs > 0) {
        timeOffsetMs = serverMs - Date.now();
        timeOffsetAt = Date.now();
      }
    } finally {
      pendingTimeSync = null;
    }
  })();
  await pendingTimeSync;
}

async function ensureSignKey(): Promise<string> {
  if (signKey && signKeyToken === accessToken && Date.now() - signKeyAt < 24 * 60 * 60 * 1000) {
    return signKey;
  }
  const payload = await acfanRequest("v2/m3u8/play/signKey", { auth: true });
  const value = payload.value as Json | null;
  const key = typeof value?.signKey === "string" ? value.signKey : typeof payload.value === "string" ? payload.value : "";
  if (!key) throw new AcfanError("获取播放签名失败");
  signKey = key;
  signKeyAt = Date.now();
  signKeyToken = accessToken;
  writeStored(SIGN_KEY_STORAGE_KEY, signKey);
  return key;
}

export async function buildAcfanPlaybackUrl(
  path: string,
  authKey: string,
  domain?: string | null,
  refresh = false,
): Promise<string> {
  initSessionIdentity();
  if (!accessToken) await ensureGuestSession();
  if (refresh) signKeyAt = 0;
  const [, key, base] = await Promise.all([syncServerTime(refresh), ensureSignKey(), discoverBase()]);
  const token = accessToken;
  if (!token || signKeyToken !== token) throw new AcfanError("登录状态已变化，请重试");
  const ts = Math.floor((Date.now() + timeOffsetMs) / 1000);
  const nonce = crypto.randomUUID
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const cleanDomain = (domain ?? "").trim();
  const source = `${path}${token}${ts}${nonce}${cleanDomain ? `domain=${cleanDomain}` : ""}`;
  const sign = await hmacSha256Hex(key, source);
  if (accessToken !== token) throw new AcfanError("登录状态已变化，请重试");
  const params = new URLSearchParams({
    path,
    token,
    ts: String(ts),
    nonce,
    sign,
    authKey: authKey || "",
    version: "2.0.0",
    off: String(Math.round(timeOffsetMs / 1000)),
    sa: String(Math.max(0, Math.round((Date.now() - timeOffsetAt) / 1000))),
  });
  if (cleanDomain) params.set("domain", cleanDomain);
  return `${base}/api/v2/m3u8/play?${params.toString()}`;
}

export function acfanImageHost(domain?: string | null): string {
  if (domain && domain.trim()) {
    const raw = domain.trim();
    if (/^https?:\/\//i.test(raw)) return raw.replace(/\/+$/, "");
    return `https://${raw.replace(/^\/+/, "").replace(/\/+$/, "")}`;
  }
  return FALLBACK_IMAGE_HOST;
}

export type AcfanImageContext = {
  domain?: string | null;
  authImageCdn?: string | null;
};

export { FALLBACK_IMAGE_HOST };
