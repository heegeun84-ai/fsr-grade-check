// 모든 테스트는 가상 데이터(A고객·B고객)만 사용한다.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "intake-test-"));
process.env.ENCRYPTION_KEY = Buffer.alloc(32, 7).toString("base64");
process.env.FILE_STORE_DIR = tmp;
process.env.RETENTION_DAYS = "180";
process.env.ADMIN_EMAIL = "admin@example.com";
process.env.APP_URL = "https://example.test";
process.env.PLANNER_NAME = "테스트";

const { encrypt, decrypt, hashToken, newToken, TOKEN_RE } = await import("@/lib/crypto");
const { loadModules, parseModule, resolveModules } = await import("@/lib/modules");
const { processAnswers } = await import("@/lib/validate");
const { setStore, getStore } = await import("@/lib/store");
const { FileStore } = await import("@/lib/store/file");
const svc = await import("@/lib/service");
const { submissionMail } = await import("@/lib/mailer");
const { buildConsentDoc } = await import("@/lib/consent");

const ALL = { required: true, optional: true, sensitive: true };
const REQ_ONLY = { required: true, optional: false, sensitive: false };

const commonAnswers = {
  "common.name": "A고객",
  "common.birth": "1985-03-01",
  "common.gender": "남성",
  "common.phone": "010-1234-5678",
  "common.email": "a@example.com",
  "common.job": "제조업 생산관리",
  "common.jobDetail": "사무실에서 생산 일정 관리",
  "common.driving": ["자가용"],
  "common.preferredTime": "평일 저녁",
  "common.channel": ["카카오톡"],
};

beforeEach(() => {
  fs.rmSync(path.join(tmp, "store.json"), { force: true });
  fs.rmSync(path.join(tmp, "outbox.jsonl"), { force: true });
  setStore(new FileStore(tmp));
});

describe("암호화·토큰", () => {
  it("필드 암호화 왕복, 다른 칸(aad)으로 옮기면 복호화 실패", () => {
    const ct = encrypt('"A고객"', "r1|common.name");
    expect(ct).not.toContain("A고객");
    expect(decrypt(ct, "r1|common.name")).toBe('"A고객"');
    expect(() => decrypt(ct, "r2|common.name")).toThrow();
  });
  it("토큰은 256비트 랜덤, 저장은 HMAC", () => {
    const t = newToken();
    expect(TOKEN_RE.test(t)).toBe(true);
    expect(newToken()).not.toBe(t);
    expect(hashToken(t)).not.toContain(t);
  });
});

describe("모듈 스키마", () => {
  it("modules 폴더의 모듈을 모두 읽는다(공통·화재매장·화재주택·사전확인·태아)", () => {
    const ids = loadModules().map((m) => m.id);
    expect(ids).toEqual(["common", "fireStore", "fireHome", "fireDisclosure", "fetal"]);
  });
  it("새 스키마 파일 1개만 추가하면 모듈로 반영된다", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mods-"));
    for (const f of fs.readdirSync("modules").filter((f) => f.endsWith(".yaml"))) fs.copyFileSync(path.join("modules", f), path.join(dir, f));
    fs.copyFileSync("modules/drafts/40-car.yaml", path.join(dir, "40-car.yaml"));
    expect(loadModules(dir).map((m) => m.id)).toContain("car");
    expect(resolveModules(["car"], dir).map((m) => m.id)).toEqual(["common", "car"]);
  });
  it("확장 예정 초안 모듈도 모두 유효한 스키마다", () => {
    for (const f of fs.readdirSync("modules/drafts").filter((f) => f.endsWith(".yaml")))
      expect(() => parseModule(f, fs.readFileSync(path.join("modules/drafts", f), "utf8"))).not.toThrow();
  });
  it("잘못된 스키마는 오류를 낸다", () => {
    expect(() => parseModule("x.yaml", "id: x\ntitle: X\nsections:\n  - title: s\n    fields:\n      - { id: a, label: A, type: radio, purpose: p }\n")).toThrow(/options/);
  });
  it("민감 필드는 필수가 될 수 없다", () => {
    for (const m of loadModules()) for (const s of m.sections) for (const f of s.fields) if (f.sensitive) expect(f.required).toBe(false);
  });
});

describe("입력 검증", () => {
  const mods = () => resolveModules(["fetal"]);
  it("민감정보 동의가 없으면 민감 필드는 버려진다(기본 비활성)", () => {
    const raw = { ...commonAnswers, "common.height": "175", "common.smoking": "흡연", "fetal.dueDate": "2027-05-01" };
    const r = processAnswers(mods(), { required: true, optional: true, sensitive: false }, raw);
    expect(r.errors).toEqual({});
    expect(r.values["common.height"]).toBeUndefined();
    expect(r.values["fetal.dueDate"]).toBeUndefined();
    const r2 = processAnswers(mods(), ALL, raw);
    expect(r2.values["common.height"]).toBe("175");
  });
  it("선택 동의가 없으면 선택 항목도 버려진다", () => {
    const r = processAnswers(mods(), REQ_ONLY, { ...commonAnswers, "common.family": [{ relation: "배우자", birthYear: "1987" }] });
    expect(r.values["common.family"]).toBeUndefined();
  });
  it("필수 항목 누락·형식 오류를 잡는다", () => {
    const r = processAnswers(mods(), ALL, { ...commonAnswers, "common.phone": "12345", "common.name": "" });
    expect(Object.keys(r.errors).sort()).toEqual(["common.name", "common.phone"]);
  });
  it("정의되지 않은 키(예: 주민번호)는 저장되지 않는다", () => {
    const r = processAnswers(mods(), ALL, { ...commonAnswers, "common.rrn": "850301-1234567" });
    expect(JSON.stringify(r.values)).not.toContain("850301");
  });
  it("조건부(showIf) 섹션: 음식점이 아니면 음식점 항목은 요구·저장하지 않는다", () => {
    const m = resolveModules(["fireStore"]);
    const base = {
      ...commonAnswers,
      "fireStore.bizType": "의류 소매",
      "fireStore.isRestaurant": "아니오",
      "fireStore.region": "경기 수원시",
      "fireStore.area": "20",
      "fireStore.ownership": "임차",
      "fireStore.structure": "철근콘크리트",
      "fireStore.storeFloor": "1층",
      "fireStore.gas": "도시가스",
      "fireStore.alcohol": "예",
    };
    const r = processAnswers(m, ALL, base);
    expect(r.errors).toEqual({});
    expect(r.values["fireStore.alcohol"]).toBeUndefined();
    const r2 = processAnswers(m, ALL, { ...base, "fireStore.isRestaurant": "예" });
    expect(Object.keys(r2.errors)).toContain("fireStore.rawFood");
  });
});

describe("동의 문서", () => {
  it("민감 필드가 없는 모듈 조합이면 민감정보 동의 블록이 없다", () => {
    const store = resolveModules(["fireStore"]);
    expect(buildConsentDoc(store, 180, "보험설계사 테스트").blocks.map((b) => b.kind)).toEqual(["required", "optional", "sensitive"]); // 공통에 키·몸무게 있음
    const doc = buildConsentDoc(resolveModules(["fetal"]), 180, "보험설계사 테스트");
    expect(doc.blocks.find((b) => b.kind === "sensitive")?.items).toContain("출산 예정일");
    expect(doc.blocks[0].retention).toContain("180일");
  });
  it("동의 항목은 질문 문장이 아닌 짧은 명칭으로 표시된다", () => {
    const doc = buildConsentDoc(resolveModules(["fireStore", "fireHome", "fireDisclosure", "fetal"]), 180, "보험설계사 테스트");
    for (const b of doc.blocks) for (const it of b.items) expect(it).not.toMatch(/[?？]|나요$/);
    expect(doc.blocks[0].items.filter((x) => x.startsWith("화재 알릴의무")).length).toBe(1);
  });
});

describe("요청 흐름(가상 데이터)", () => {
  it("동의 미체크 시 제출 불가", async () => {
    const { token } = await svc.createRequest({ alias: "A고객", modules: [], validDays: 7 }, "test");
    const r = await svc.submit({ token, consent: { required: false, optional: true, sensitive: true }, answers: commonAnswers });
    expect(r).toEqual({ ok: false, code: "consent" });
  });

  it("제출 → 암호화 저장, 동의 일시·버전 저장, 1회 제출 후 만료, 알림 메일에 개인정보 없음", async () => {
    const { id, token } = await svc.createRequest({ alias: "B고객", modules: ["fetal"], validDays: 7 }, "test");
    const r = await svc.submit({ token, consent: ALL, answers: { ...commonAnswers, "fetal.dueDate": "2027-05-01" } });
    expect(r).toEqual({ ok: true });

    const raw = fs.readFileSync(path.join(tmp, "store.json"), "utf8");
    expect(raw).not.toContain("010-1234-5678");
    expect(raw).not.toContain("a@example.com");
    expect(raw).not.toContain(token);

    const rec = (await getStore().getRequest(id))!;
    expect(rec.status).toBe("submitted");
    expect(rec.consent?.version).toBe("2026-12-v2");
    expect(rec.consent?.agreedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect(rec.consent?.sensitive).toBe(true);
    expect(svc.decryptAnswers(rec)["fetal.dueDate"]).toBe("2027-05-01");

    expect(await svc.openLink(token)).toEqual({ state: "submitted" });
    const again = await svc.submit({ token, consent: ALL, answers: commonAnswers });
    expect(again).toEqual({ ok: false, code: "submitted" });

    const mail = fs.readFileSync(path.join(tmp, "outbox.jsonl"), "utf8");
    for (const pii of ["A고객", "B고객", "010-1234-5678", "a@example.com", "1985"]) expect(mail).not.toContain(pii);
    expect(mail).toContain(`/admin/r/${id}`);
  });

  it("만료된 링크·없는 링크는 안내 상태만 돌려준다", async () => {
    const { id, token } = await svc.createRequest({ alias: "A고객", modules: [], validDays: 1 }, "test");
    const rec = (await getStore().getRequest(id))!;
    await getStore().updateRequest({ ...rec, expiresAt: new Date(Date.now() - 1000).toISOString() });
    expect(await svc.openLink(token)).toEqual({ state: "expired" });
    expect(await svc.openLink(newToken())).toEqual({ state: "invalid" });
    expect(await svc.openLink("../../etc")).toEqual({ state: "invalid" });
  });

  it("보관기간 경과 데이터 자동 파기 + 파기 로그(로그에 별칭 없음)", async () => {
    const { id, token } = await svc.createRequest({ alias: "A고객", modules: [], validDays: 7 }, "test");
    await svc.submit({ token, consent: ALL, answers: commonAnswers });
    const notYet = await svc.purgeExpired("test", Date.now() + 179 * 86400_000);
    expect(notYet.purged).toBe(0);
    const r = await svc.purgeExpired("test", Date.now() + 181 * 86400_000);
    expect(r.purged).toBe(1);
    expect(await getStore().getRequest(id)).toBeNull();
    const logs = await getStore().listLogs();
    expect(logs[0]).toMatchObject({ action: "auto_purge", requestId: id });
    expect(JSON.stringify(logs)).not.toContain("A고객");
  });

  it("수동 파기·열람 기록이 남는다", async () => {
    const { id, token } = await svc.createRequest({ alias: "A고객", modules: [], validDays: 7 }, "test");
    await svc.submit({ token, consent: REQ_ONLY, answers: commonAnswers });
    await svc.viewRequest(id, "admin");
    await svc.destroyRequest(id, "admin");
    const actions = (await getStore().listLogs()).map((l) => l.action);
    expect(actions.slice(0, 2)).toEqual(["destroy", "view"]);
  });

  it("링크 재발급: 기존 링크는 즉시 무효, 새 링크로 제출 가능, 제출된 건은 재발급 불가", async () => {
    const { id, token } = await svc.createRequest({ alias: "A고객", modules: [], validDays: 7 }, "test");
    const r = await svc.reissueLink(id, 3, "test");
    expect(r.token).not.toBe(token);
    expect(await svc.openLink(token)).toEqual({ state: "invalid" });
    expect((await svc.openLink(r.token)).state).toBe("ok");
    expect(await svc.submit({ token: r.token, consent: ALL, answers: commonAnswers })).toEqual({ ok: true });
    await expect(svc.reissueLink(id, 7, "test")).rejects.toThrow(/제출된/);
    expect((await getStore().listLogs()).map((l) => l.action)).toContain("reissue");
  });

  it("숫자만 입력한 생년월일·전화번호도 표준 형식으로 저장된다", () => {
    const r = processAnswers(resolveModules([]), REQ_ONLY, { ...commonAnswers, "common.birth": "19850301", "common.phone": "010 1234 5678" });
    expect(r.errors).toEqual({});
    expect(r.values["common.birth"]).toBe("1985-03-01");
    expect(r.values["common.phone"]).toBe("010-1234-5678");
    const bad = processAnswers(resolveModules([]), REQ_ONLY, { ...commonAnswers, "common.birth": "19851301" });
    expect(bad.errors["common.birth"]).toMatch(/8자리/);
  });

  it("알림 메일 본문에는 관리자 링크 외 정보가 없다", () => {
    const m = submissionMail("abc123");
    expect(m.subject).not.toMatch(/고객님|[0-9]{3}-/);
    expect(m.text).toContain("https://example.test/admin/r/abc123");
  });
});
