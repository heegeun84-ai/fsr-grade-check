// 상담 준비 요약·AI 비식별 요약 테스트. 가상 데이터(B고객)만 사용한다.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "intake-sum-"));
process.env.ENCRYPTION_KEY = Buffer.alloc(32, 9).toString("base64");
process.env.FILE_STORE_DIR = tmp;
process.env.RETENTION_DAYS = "180";
process.env.APP_URL = "https://example.test";

const { ageBand, deidSummary, insuranceAge, manAge, prepSummary, province, scrub } = await import("@/lib/summary");
const { setStore, getStore } = await import("@/lib/store");
const { FileStore } = await import("@/lib/store/file");
const svc = await import("@/lib/service");

const TODAY = new Date(2026, 11, 18); // 2026-12-18

// 식별정보가 잔뜩 들어간 가상 응답
const B = {
  "common.name": "B고객가상",
  "common.birth": "1990-07-15",
  "common.gender": "여성",
  "common.phone": "010-9876-5432",
  "common.email": "bcustomer@example.com",
  "common.job": "음식점 운영",
  "common.jobDetail": "주방 관리, 연락은 010 2222 3333 으로",
  "common.driving": ["자가용"],
  "common.height": "163",
  "common.weight": "55",
  "common.drinking": "주 1~2회",
  "common.smoking": "비흡연",
  "common.family": [{ relation: "자녀", birthYear: "2020" }],
  "common.insurances": [{ company: "가상생명", kind: "실손", premium: "3" }, { company: "가상화재", kind: "암", premium: "5" }],
  "common.preferredTime": "12월 20일 오후 3시",
  "common.channel": ["전화"],
  "fireStore.storeName": "가상분식본점",
  "fireStore.bizType": "분식점",
  "fireStore.isRestaurant": "예",
  "fireStore.region": "경기도 수원시 영통구",
  "fireStore.addressDetail": "가상로 12 101호",
  "fireStore.area": "20",
  "fireStore.ownership": "임차",
  "fireStore.ownerName": "가상사업주",
  "fireStore.ownerRelation": "배우자",
  "fireStore.structure": "샌드위치패널",
  "fireStore.storeFloor": "1층",
  "fireStore.gas": "LPG",
  "fireStore.interior": "3000",
  "fireStore.fixtures": "1500",
  "fireStore.stock": "500",
  "fireStore.alcohol": "아니오",
  "fireStore.rawFood": "아니오",
  "fireStore.separateSpace": "아니오",
  "fireStore.hasFire": "아니오",
  "fireHome.residence": "전세 거주",
  "fireHome.holderSelf": "아니오",
  "fireHome.holderName": "가상집주인",
  "fireHome.holderRelation": "기타",
  "fireHome.region": "서울특별시 송파구",
  "fireHome.addressDetail": "가상아파트 7동 707호",
  "fireHome.homeType": "아파트",
  "fireHome.area": "25",
  "fireDisclosure.q2": "예",
  "fireDisclosure.q16": "아니오",
  "fireDisclosure.q21": "잘 모르겠음",
  "fetal.dueDate": "2027-05-01",
  "fetal.weeks": "20",
  "fetal.multiple": "단태아",
  "fetal.motherBirth": "1990-07-15",
  "fetal.coverage": ["선천이상"],
};
const MODS = ["common", "fireStore", "fireHome", "fireDisclosure", "fetal"];
const LEAKS = [
  "B고객가상", "010-9876-5432", "9876", "bcustomer", "1990", "07-15", "가상로", "101호", "가상분식", "가상사업주", "가상집주인",
  "가상아파트", "707", "12월 20일", "2222", "수원", "송파", "163", "55kg", "비흡연", "주 1~2회", "2027-05", "20주", "단태아", "가상생명", "가상화재",
];

describe("나이·지역 변환", () => {
  it("만 나이와 보험나이(6개월 상령)", () => {
    expect(manAge("1990-07-15", TODAY)).toBe(36);
    // 마지막 생일 2026-07-15 + 6개월 = 2027-01-15 이전 → 보험나이 36
    expect(insuranceAge("1990-07-15", TODAY)).toEqual({ age: 36, nextUp: "2027.01.15" });
    // 마지막 생일 2026-03-01 + 6개월 = 2026-09-01 경과 → 보험나이 +1
    expect(insuranceAge("1985-03-01", TODAY)).toEqual({ age: 42, nextUp: "2027.09.01" });
  });
  it("연령대·시도·자유기재 마스킹", () => {
    expect(ageBand(36)).toBe("30대 중반");
    expect(ageBand(41)).toBe("40대 초반");
    expect(ageBand(6)).toBe("10세 미만");
    expect(province("경기도 수원시")).toBe("경기");
    expect(province("서울특별시 송파구")).toBe("서울");
    expect(scrub("연락 010-1111-2222, a@b.co, 900101-1234567")).not.toMatch(/\d{4}|@/);
  });
});

describe("AI 비식별 요약", () => {
  const d = deidSummary(B, MODS, TODAY);
  const all = d.text + JSON.stringify(d.json);
  it("식별정보·민감정보가 들어가지 않는다", () => {
    for (const leak of LEAKS) expect(all, leak).not.toContain(leak);
  });
  it("상담에 쓸 비식별 정보는 남는다", () => {
    expect(d.text).toContain("30대 중반 여성");
    expect(d.text).toContain("경기 소재 분식점");
    expect(d.text).toContain("월 합계 약 8만원");
    expect(d.text).toContain("관심 보장: 선천이상");
    expect(d.text).toContain("예: 3년 내 화재사고");
    expect(d.text).toContain("잘 모르겠음: 주변 20m 위험 시설");
    expect(d.excludedModules).toEqual([]);
  });
  it("규칙이 없는 모듈은 통째로 제외", () => {
    const x = deidSummary({ ...B, "car.plate": "12가3456" }, [...MODS, "car"], TODAY);
    expect(x.excludedModules).toEqual(["car"]);
    expect(x.text + JSON.stringify(x.json)).not.toContain("3456");
  });
});

describe("상담 준비 요약", () => {
  const p = prepSummary(B, MODS, TODAY);
  const txt = JSON.stringify(p);
  it("모듈별 섹션과 확인 포인트", () => {
    expect(p.map((s) => s.title)).toEqual(["고객 기본", "화재 — 매장·사업장", "화재 — 주택", "화재 — 사전 확인 질문(참고)", "태아"]);
    expect(txt).toContain("보험나이 36세");
    expect(txt).toContain("BMI 20.7");
    expect(txt).toContain("샌드위치패널");
    expect(txt).toContain("LPG");
    expect(txt).toContain("5,000만원"); // 가액 합계
    expect(txt).toContain("'잘 모르겠음' → 청약 전 재확인: 주변 20m 위험 시설");
    expect(txt).toContain("응답 목록에 없는 유형: 건강·질병, 종신, 정기");
  });
  it("민감정보 미동의(응답 없음)여도 오류 없이 만든다", () => {
    const q = prepSummary({ "common.gender": "남성" }, ["common", "fetal"], TODAY);
    expect(JSON.stringify(q)).toContain("민감정보 미동의 또는 미입력");
  });
});

describe("AI 시트 내보내기와 파기 연동", () => {
  beforeEach(() => {
    fs.rmSync(path.join(tmp, "store.json"), { force: true });
    setStore(new FileStore(tmp));
  });
  const ans = {
    "common.name": "B고객가상", "common.birth": "1990-07-15", "common.gender": "여성", "common.phone": "010-9876-5432",
    "common.email": "bcustomer@example.com", "common.job": "사무직", "common.jobDetail": "문서 작업", "common.driving": ["자가용"], "common.preferredTime": "평일 오전", "common.channel": ["전화"],
  };
  const store = () => getStore() as InstanceType<typeof FileStore>;

  it("내보내기 → 수동 파기 시 AI 요약도 삭제·로그", async () => {
    const { id, token } = await svc.createRequest({ alias: "B고객", modules: [], validDays: 7 }, "t");
    expect(await svc.submit({ token, consent: { required: true, optional: true, sensitive: false }, answers: ans })).toEqual({ ok: true });
    const { summaryId } = await svc.exportAiSummary(id, "t");
    expect(summaryId).toMatch(/^S-[0-9a-f]{16}$/);
    expect(summaryId).not.toContain(id);
    const rows = await store().listAiSummaries();
    expect(rows).toHaveLength(1);
    expect(JSON.stringify(rows)).not.toMatch(/B고객|9876|bcustomer|1990/);
    await svc.exportAiSummary(id, "t"); // 다시 내보내도 1행(덮어쓰기)
    expect(await store().listAiSummaries()).toHaveLength(1);
    expect((await getStore().getRequest(id))?.aiExportedAt).toBeTruthy();

    await svc.destroyRequest(id, "t");
    expect(await store().listAiSummaries()).toHaveLength(0);
    const logs = await getStore().listLogs();
    expect(logs[0]).toMatchObject({ action: "destroy", note: "수동 파기 + AI 요약 삭제" });
    expect(logs.some((l) => l.action === "ai_export")).toBe(true);
  });

  it("보관기간 만료 자동 파기 때도 AI 요약 삭제", async () => {
    const { id, token } = await svc.createRequest({ alias: "B고객", modules: [], validDays: 7 }, "t");
    expect(await svc.submit({ token, consent: { required: true, optional: false, sensitive: false }, answers: ans })).toEqual({ ok: true });
    await svc.exportAiSummary(id, "t");
    await svc.purgeExpired("t", Date.now() + 181 * 86400_000);
    expect(await store().listAiSummaries()).toHaveLength(0);
    expect((await getStore().listLogs())[0].note).toContain("AI 요약 삭제");
  });

  it("미제출 요청은 내보낼 수 없다", async () => {
    const { id } = await svc.createRequest({ alias: "B고객", modules: [], validDays: 7 }, "t");
    await expect(svc.exportAiSummary(id, "t")).rejects.toThrow("제출된 요청만");
  });
});
