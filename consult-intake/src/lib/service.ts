import "server-only";
import { aiSummaryId, decrypt, encrypt, hashToken, newId, newToken, TOKEN_RE } from "./crypto";
import { buildConsentDoc } from "./consent";
import { planner, retentionDays } from "./env";
import { submissionMail, sendMail } from "./mailer";
import { loadModules, resolveModules } from "./modules";
import type { AnswerValue, Answers, ConsentChoice, FieldDef, ModuleDef } from "./schema-types";
import { getStore } from "./store";
import type { LogEntry, RequestRecord } from "./store/types";
import { deidSummary, prepSummary, type DeidResult, type PrepSection } from "./summary";
import { processAnswers } from "./validate";

const DAY = 24 * 60 * 60 * 1000;
/** 제출되지 않고 만료된 링크(별칭만 있음)는 만료 후 이 기간이 지나면 정리 */
const EXPIRED_GRACE_DAYS = 7;

async function log(action: LogEntry["action"], requestId: string, actor: string, note?: string) {
  await getStore().appendLog({ at: new Date().toISOString(), action, requestId, actor, note });
}

// ── 설계사: 요청 만들기 ─────────────────────────────────────────

export interface CreateInput {
  alias: string;
  modules: string[];
  validDays: number;
}

export async function createRequest(input: CreateInput, actor: string) {
  const alias = input.alias.trim().slice(0, 30);
  if (!alias) throw new Error("고객 별칭을 입력해 주세요.");
  const validDays = Math.min(30, Math.max(1, Math.floor(input.validDays || 7)));
  const all = loadModules();
  const known = new Set(all.map((m) => m.id));
  const chosen = Array.from(new Set(input.modules)).filter((id) => known.has(id));
  const mods = resolveModules(chosen);
  const token = newToken();
  const now = new Date();
  const rec: RequestRecord = {
    id: newId(),
    tokenHash: hashToken(token),
    alias,
    modules: mods.map((m) => m.id),
    status: "pending",
    createdAt: now.toISOString(),
    expiresAt: new Date(now.getTime() + validDays * DAY).toISOString(),
    moduleVersions: Object.fromEntries(mods.map((m) => [m.id, m.version])),
  };
  await getStore().createRequest(rec);
  await log("create", rec.id, actor, `모듈: ${rec.modules.join(",")} / 유효 ${validDays}일`);
  return { id: rec.id, token, expiresAt: rec.expiresAt, modules: mods };
}

/** 미제출 요청의 링크를 새로 발급한다. 기존 링크는 즉시 무효가 된다(원문 토큰을 저장하지 않으므로 '재복사' 대신 재발급). */
export async function reissueLink(id: string, validDays: number, actor: string) {
  const rec = await getStore().getRequest(id);
  if (!rec) throw new Error("요청을 찾을 수 없습니다.");
  if (rec.status !== "pending") throw new Error("이미 제출된 요청은 링크를 다시 발급할 수 없습니다.");
  const days = Math.min(30, Math.max(1, Math.floor(validDays || 7)));
  const token = newToken();
  const updated: RequestRecord = {
    ...rec,
    tokenHash: hashToken(token),
    expiresAt: new Date(Date.now() + days * DAY).toISOString(),
  };
  await getStore().updateRequest(updated);
  await log("reissue", rec.id, actor, `유효 ${days}일 (기존 링크 무효)`);
  return { id: rec.id, token, expiresAt: updated.expiresAt, modules: resolveModules(rec.modules) };
}

// ── 고객: 링크 열기·제출 ─────────────────────────────────────────

export type LinkState =
  | { state: "ok"; record: RequestRecord; modules: ModuleDef[] }
  | { state: "invalid" | "expired" | "submitted" };

export async function openLink(token: string): Promise<LinkState> {
  if (!TOKEN_RE.test(token)) return { state: "invalid" };
  const rec = await getStore().findByTokenHash(hashToken(token));
  if (!rec) return { state: "invalid" };
  if (rec.status === "submitted") return { state: "submitted" };
  if (Date.now() > Date.parse(rec.expiresAt)) return { state: "expired" };
  return { state: "ok", record: rec, modules: resolveModules(rec.modules) };
}

export interface SubmitPayload {
  token: string;
  consent: ConsentChoice;
  answers: Record<string, unknown>;
}

export type SubmitResult = { ok: true } | { ok: false; code: "invalid" | "expired" | "submitted" | "consent" | "validation"; errors?: Record<string, string> };

export async function submit(p: SubmitPayload): Promise<SubmitResult> {
  const link = await openLink(String(p.token ?? ""));
  if (link.state !== "ok") return { ok: false, code: link.state };
  const consent: ConsentChoice = {
    required: p.consent?.required === true,
    optional: p.consent?.optional === true,
    sensitive: p.consent?.sensitive === true,
  };
  if (!consent.required) return { ok: false, code: "consent" };

  const { record: rec, modules } = link;
  const { values, errors } = processAnswers(modules, consent, p.answers ?? {});
  if (Object.keys(errors).length) return { ok: false, code: "validation", errors };

  const now = new Date();
  const doc = buildConsentDoc(modules, retentionDays(), planner().display);
  const enc: Record<string, string> = {};
  for (const [k, v] of Object.entries(values)) enc[k] = encrypt(JSON.stringify(v), `${rec.id}|${k}`);

  const updated: RequestRecord = {
    ...rec,
    status: "submitted",
    submittedAt: now.toISOString(),
    retainUntil: new Date(now.getTime() + retentionDays() * DAY).toISOString(),
    consent: { version: doc.version, textHash: doc.textHash, agreedAt: now.toISOString(), ...consent },
    answers: enc,
  };
  // 저장 직전 상태 재확인(동시 제출 방지 보조)
  const latest = await getStore().getRequest(rec.id);
  if (!latest || latest.status !== "pending") return { ok: false, code: "submitted" };
  await getStore().updateRequest(updated);
  await log("submit", rec.id, "customer");

  try {
    await sendMail(submissionMail(rec.id, now));
  } catch (e) {
    await log("mail_failed", rec.id, "system", e instanceof Error ? e.name : "error");
  }
  return { ok: true };
}

// ── 설계사: 열람·파기 ───────────────────────────────────────────

export interface ViewSection {
  title: string;
  rows: { label: string; value: AnswerValue; field: Pick<FieldDef, "type" | "unit" | "fields">; sensitive?: boolean }[];
}
export interface ViewModule {
  id: string;
  title: string;
  sections: ViewSection[];
}

export function decryptAnswers(rec: RequestRecord): Answers {
  const out: Answers = {};
  for (const [k, v] of Object.entries(rec.answers ?? {})) out[k] = JSON.parse(decrypt(v, `${rec.id}|${k}`));
  return out;
}

export interface RequestView {
  record: RequestRecord;
  view: ViewModule[];
  prep: PrepSection[];
  deid: DeidResult | null;
  aiExportReady: boolean;
}

export async function viewRequest(id: string, actor: string): Promise<RequestView | null> {
  const rec = await getStore().getRequest(id);
  if (!rec) return null;
  let view: ViewModule[] = [];
  let prep: PrepSection[] = [];
  let deid: DeidResult | null = null;
  if (rec.status === "submitted") {
    await log("view", rec.id, actor);
    const answers = decryptAnswers(rec);
    const today = new Date();
    prep = prepSummary(answers, rec.modules, today);
    deid = deidSummary(answers, rec.modules, today);
    view = resolveModules(rec.modules).map((m) => ({
      id: m.id,
      title: m.title,
      sections: m.sections
        .map((s) => ({
          title: s.title,
          rows: s.fields
            .filter((f) => answers[`${m.id}.${f.id}`] !== undefined)
            .map((f) => ({ label: f.label, value: answers[`${m.id}.${f.id}`], field: { type: f.type, unit: f.unit, fields: f.fields }, sensitive: f.sensitive })),
        }))
        .filter((s) => s.rows.length > 0),
    })).filter((m) => m.sections.length > 0);
  }
  return { record: rec, view, prep, deid, aiExportReady: getStore().aiExportReady() };
}

/** 비식별 요약을 AI 공유용 시트에 쓴다(같은 요청은 덮어쓰기). 원본은 나가지 않는다. */
export async function exportAiSummary(id: string, actor: string) {
  const store = getStore();
  if (!store.aiExportReady()) throw new Error("AI 요약 시트가 설정되지 않았습니다(AI_SUMMARY_SPREADSHEET_ID).");
  const rec = await store.getRequest(id);
  if (!rec || rec.status !== "submitted") throw new Error("제출된 요청만 내보낼 수 있습니다.");
  const answers = decryptAnswers(rec);
  const d = deidSummary(answers, rec.modules, new Date());
  const summaryId = aiSummaryId(rec.id);
  const at = new Date().toISOString();
  await store.upsertAiSummary({ summaryId, exportedAt: at, text: d.text, json: JSON.stringify(d.json) });
  await store.updateRequest({ ...rec, aiExportedAt: at });
  await log("ai_export", rec.id, actor, `요약 ${summaryId}${d.excludedModules.length ? ` / 제외 모듈: ${d.excludedModules.join(",")}` : ""}`);
  return { summaryId };
}

/** 원본과 함께 AI 요약도 지운다. 지웠으면 로그 메모에 붙일 문구 반환 */
async function removeAiSummary(rec: RequestRecord): Promise<string> {
  if (rec.status !== "submitted") return "";
  const removed = await getStore().deleteAiSummary(aiSummaryId(rec.id));
  if (removed) return " + AI 요약 삭제";
  return rec.aiExportedAt ? " (내보낸 AI 요약을 찾지 못함: AI 시트를 직접 확인하세요)" : "";
}

export async function destroyRequest(id: string, actor: string, reason = "수동 파기") {
  const rec = await getStore().getRequest(id);
  if (!rec) return false;
  // AI 요약을 먼저 지운다: 원본 삭제 뒤 실패하면 요약을 찾을 근거(요청 id)가 사라지므로.
  const extra = await removeAiSummary(rec);
  await getStore().deleteRequest(id);
  await log("destroy", id, actor, reason + extra);
  return true;
}

/** 보관기간 경과 데이터 자동 파기 + 만료된 미제출 링크 정리 */
export async function purgeExpired(actor = "system", now = Date.now()) {
  const store = getStore();
  let purged = 0;
  let cleaned = 0;
  for (const r of await store.listRequests()) {
    if (r.status === "submitted" && r.retainUntil && Date.parse(r.retainUntil) <= now) {
      const extra = await removeAiSummary(r);
      await store.deleteRequest(r.id);
      await log("auto_purge", r.id, actor, `보관기간 만료(${r.retainUntil.slice(0, 10)})${extra}`);
      purged++;
    } else if (r.status === "pending" && Date.parse(r.expiresAt) + EXPIRED_GRACE_DAYS * DAY <= now) {
      await store.deleteRequest(r.id);
      await log("expired_cleanup", r.id, actor, "미제출 만료 링크 정리");
      cleaned++;
    }
  }
  return { purged, cleaned };
}

export async function listRequests() {
  return (await getStore().listRequests()).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function listLogs(limit = 300) {
  return getStore().listLogs(limit);
}

export function selectableModules() {
  return loadModules().map((m) => ({ id: m.id, title: m.title, description: m.description ?? "", locked: !!m.locked }));
}
