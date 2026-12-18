// 상담 준비 요약(설계사용)과 AI 전달용 비식별 요약.
// 외부 AI API를 호출하지 않는 규칙 기반 처리다(원본이 국외 서버로 나가지 않음).
// '확인 포인트'는 응답 내용을 기준으로 상담 때 확인할 항목을 짚는 것이며, 인수·보험료 판단이 아니다.
import type { AnswerValue, Answers } from "./schema-types";

const str = (v: AnswerValue | undefined) => (typeof v === "string" ? v : undefined);
const arr = (v: AnswerValue | undefined) => (Array.isArray(v) && typeof v[0] !== "object" ? (v as string[]) : []);
const items = (v: AnswerValue | undefined) => (Array.isArray(v) && typeof v[0] === "object" ? (v as Record<string, string>[]) : []);
const num = (v: AnswerValue | undefined) => (typeof v === "string" && v !== "" && Number.isFinite(Number(v)) ? Number(v) : undefined);
const won = (man: number) => (man >= 10000 ? `${(man / 10000).toLocaleString("ko-KR", { maximumFractionDigits: 2 })}억원` : `${man.toLocaleString("ko-KR")}만원`);

// ── 나이 ─────────────────────────────────────────────────

export function manAge(birthIso: string, today = new Date()): number {
  const [y, m, d] = birthIso.split("-").map(Number);
  let age = today.getFullYear() - y;
  if (today.getMonth() + 1 < m || (today.getMonth() + 1 === m && today.getDate() < d)) age--;
  return age;
}

/** 보험나이(참고): 만 나이에 마지막 생일 후 6개월이 지났으면 1세를 더한다. 상령일 = 생일 + 6개월. */
export function insuranceAge(birthIso: string, today = new Date()): { age: number; nextUp: string } {
  const [y, m, d] = birthIso.split("-").map(Number);
  const age = manAge(birthIso, today);
  const lastBirthday = new Date(y + age, m - 1, d);
  const halfway = new Date(lastBirthday);
  halfway.setMonth(halfway.getMonth() + 6);
  const passed = today >= halfway;
  const nextUpDate = passed ? new Date(y + age + 1, m - 1 + 6, d) : halfway;
  const nextUp = `${nextUpDate.getFullYear()}.${String(nextUpDate.getMonth() + 1).padStart(2, "0")}.${String(nextUpDate.getDate()).padStart(2, "0")}`;
  return { age: age + (passed ? 1 : 0), nextUp };
}

export function ageBand(age: number): string {
  if (age < 10) return "10세 미만";
  const decade = Math.floor(age / 10) * 10;
  const r = age % 10;
  return `${decade}대 ${r <= 3 ? "초반" : r <= 6 ? "중반" : "후반"}`;
}

/** 시·도 단위로만 남긴다: "경기 수원시 영통구" → "경기" */
export function province(region?: string): string | undefined {
  if (!region) return undefined;
  const t = region.trim().split(/\s+/)[0];
  return t.replace(/(특별시|광역시|특별자치시|특별자치도|도)$/, "") || undefined;
}

/** 자유기재 문장에서 연락처·이메일·긴 숫자열(주민번호·계좌 등)을 가린다. */
export function scrub(text: string): string {
  return text
    .replace(/[^\s@]+@[^\s@]+\.[^\s@]+/g, "[이메일 삭제]")
    .replace(/01[016789][-\s.]?\d{3,4}[-\s.]?\d{4}/g, "[연락처 삭제]")
    .replace(/\d{6}[-\s]?[1-8]\d{6}/g, "[번호 삭제]")
    .replace(/\d[\d-]{8,}\d/g, "[번호 삭제]");
}

// ── 상담 준비 요약(설계사용, 원본 포함) ─────────────────────

const DISCLOSURE_LABEL: Record<string, string> = {
  q1: "무허가·천막·증축 등 특수 건물",
  q2: "3년 내 화재사고",
  q13: "특수 목적물",
  q16: "스프링클러 설치",
  q17: "스프링클러 정기 점검",
  q18: "화재 경비 시스템",
  q19: "구내 금연",
  q20: "소방서 10km 이내",
  q21: "주변 20m 위험 시설",
  q22: "음식물배상 대상 업종",
};

export interface PrepSection {
  title: string;
  lines: string[];
  points: string[];
}

export function prepSummary(a: Answers, modules: string[], today = new Date()): PrepSection[] {
  const g = (k: string) => a[k];
  const out: PrepSection[] = [];

  // 기본
  {
    const lines: string[] = [];
    const points: string[] = [];
    const birth = str(g("common.birth"));
    if (birth) {
      const ia = insuranceAge(birth, today);
      lines.push(`${str(g("common.gender")) ?? ""} · 만 ${manAge(birth, today)}세 · 보험나이 ${ia.age}세 (다음 상령일 ${ia.nextUp}, 참고)`);
    }
    const job = str(g("common.job"));
    if (job) lines.push(`직업: ${job}${str(g("common.jobDetail")) ? ` — ${str(g("common.jobDetail"))}` : ""}`);
    const drive = arr(g("common.driving"));
    if (drive.length) lines.push(`운전: ${drive.join(", ")}`);
    if (drive.some((d) => d.startsWith("이륜차"))) points.push("이륜차 운전: 직업·운전 위험 고지와 가입 가능 범위 확인");
    if (drive.includes("영업용")) points.push("영업용 운전: 직업 위험등급 확인");
    const ch = arr(g("common.channel"));
    const pt = str(g("common.preferredTime"));
    if (pt || ch.length) lines.push(`상담 희망: ${pt ?? "-"} / ${ch.join(", ") || "-"}`);

    const h = num(g("common.height"));
    const w = num(g("common.weight"));
    if (h && w) {
      const bmi = w / (h / 100) ** 2;
      lines.push(`체격(참고): ${h}cm · ${w}kg · BMI ${bmi.toFixed(1)}`);
    }
    const smoke = str(g("common.smoking"));
    const drink = str(g("common.drinking"));
    if (smoke || drink) lines.push(`생활습관(참고): ${[smoke, drink ? `음주 ${drink}` : undefined].filter(Boolean).join(" · ")}`);
    if (smoke === "비흡연") points.push("비흡연: 비흡연·건강체 할인 적용 가능 상품 확인");

    const fam = items(g("common.family"));
    if (fam.length) {
      lines.push(`가족: ${fam.map((f) => `${f.relation ?? "가족"}${f.birthYear ? `(${f.birthYear}년생)` : ""}`).join(", ")}`);
      if (fam.some((f) => f.relation === "자녀")) points.push("자녀 있음: 어린이 보장·교육자금 니즈 확인");
    }
    const ins = items(g("common.insurances"));
    if (ins.length) {
      const total = ins.reduce((s, i) => s + (Number(i.premium) || 0), 0);
      lines.push(`기존 보험 ${ins.length}건 · 월 합계 약 ${won(total)}`);
      for (const i of ins) lines.push(`  - ${[i.company, i.kind, i.premium ? `월 ${i.premium}만원` : ""].filter(Boolean).join(" · ")}`);
      const kinds = new Set(ins.map((i) => i.kind));
      const missing = ["실손", "암", "건강·질병", "종신", "정기"].filter((k) => !kinds.has(k));
      if (missing.length) points.push(`응답 목록에 없는 유형: ${missing.join(", ")} (실제 미가입 여부는 상담 때 확인)`);
    } else points.push("기존 보험 응답 없음: 보장 분석용 가입 내역 확인");
    out.push({ title: "고객 기본", lines, points });
  }

  if (modules.includes("fireStore")) {
    const lines: string[] = [];
    const points: string[] = [];
    const p = (k: string) => g(`fireStore.${k}`);
    lines.push(`${str(p("bizType")) ?? "업종 미기재"} · ${str(p("region")) ?? ""}${str(p("addressDetail")) ? ` ${str(p("addressDetail"))}` : ""}`);
    const fa = num(p("floorsAbove"));
    const fb = num(p("floorsBelow"));
    const bld = fa !== undefined ? `건물 지상 ${fa}층${fb ? `/지하 ${fb}층` : ""}` : undefined;
    lines.push([str(p("ownership")), num(p("area")) !== undefined ? `면적 ${num(p("area"))}평` : undefined, str(p("storeFloor")), bld, str(p("structure"))].filter(Boolean).join(" · "));
    const vals = [["시설", num(p("interior"))], ["집기", num(p("fixtures"))], ["재고", num(p("stock"))]] as const;
    const sum = vals.reduce((s, [, v]) => s + (v ?? 0), 0);
    if (sum) lines.push(`가액(응답): ${vals.filter(([, v]) => v).map(([n, v]) => `${n} ${won(v!)}`).join(" · ")} = ${won(sum)}`);
    if (str(p("openDate"))) lines.push(`오픈(예정)일: ${str(p("openDate"))!.replaceAll("-", ".")}`);
    if (str(p("hasFire")) === "예") points.push(`기존 화재보험 있음${str(p("fireExpiry")) ? `, 만기 ${str(p("fireExpiry"))!.replace("-", ".")}` : ""}: 만기 시점에 맞춰 제안`);
    if (str(p("ownership")) === "임차") points.push("임차: 시설·집기·재고와 임차자배상책임 검토");
    if (str(p("structure")) === "샌드위치패널") points.push("샌드위치패널 구조: 건물 급수·인수 기준 확인");
    if (str(p("structure")) === "잘 모르겠음") points.push("건물 구조 미상: 건축물대장으로 확인");
    if (str(p("gas")) === "LPG") points.push("LPG 사용: 가스사고배상책임 등 관련 의무보험 해당 여부 확인 (확인 필요)");
    if (["일부 층만 설치", "없음"].includes(str(p("fireDoor")) ?? "")) points.push(`방화문 ${str(p("fireDoor"))}: 위험 고지 확인`);
    if (str(p("isRestaurant")) === "예") {
      points.push("음식점: 다중이용업소 화재배상책임보험 대상 여부(면적·층 기준) 위생과·소방서 확인 (확인 필요)");
      if (str(p("rawFood")) === "예") points.push("회류 판매: 음식물배상책임 인수 기준 확인");
      if (str(p("alcohol")) === "예") points.push("주류 판매: 업종 분류·위험 확인");
      if (str(p("separateSpace")) === "예") points.push("별도 작업장·창고: 목적물 포함 여부 확인");
    }
    if (str(p("ownerName"))) lines.push(`사업주: ${str(p("ownerName"))}${str(p("ownerRelation")) ? ` (${str(p("ownerRelation"))})` : ""}`);
    if (str(p("floorUses"))) lines.push(`층별 업종: ${str(p("floorUses"))}`);
    points.push("건축물대장 확인(사용승인연도·구조·용도)");
    out.push({ title: "화재 — 매장·사업장", lines, points });
  }

  if (modules.includes("fireHome")) {
    const lines: string[] = [];
    const points: string[] = [];
    const p = (k: string) => g(`fireHome.${k}`);
    lines.push(`${str(p("homeType")) ?? "-"} · ${str(p("region")) ?? ""}${str(p("addressDetail")) ? ` ${str(p("addressDetail"))}` : ""} · ${num(p("area")) ?? "-"}평 · ${str(p("residence")) ?? "-"}`);
    if (num(p("household"))) lines.push(`가재도구(응답): ${won(num(p("household"))!)}`);
    if (str(p("holderSelf")) === "아니오") lines.push(`명의자: ${str(p("holderName")) ?? "-"} (${str(p("holderRelation")) ?? "-"})`);
    const res = str(p("residence")) ?? "";
    if (res.includes("전세") || res.includes("월세")) points.push("임차 거주: 가재도구와 임차자배상책임 중심으로 검토");
    if (res.startsWith("임대")) points.push("임대 중: 소유자 건물 보장과 임대 관련 배상책임 검토");
    if (str(p("coOwned")) === "예") points.push("공동명의: 계약자·피보험자 구성 확인");
    if (str(p("hasFire")) === "예") points.push(`기존 화재보험 있음${str(p("fireExpiry")) ? `, 만기 ${str(p("fireExpiry"))!.replace("-", ".")}` : ""}`);
    out.push({ title: "화재 — 주택", lines, points });
  }

  if (modules.includes("fireDisclosure")) {
    const yes: string[] = [];
    const unknown: string[] = [];
    const no: string[] = [];
    for (const [q, label] of Object.entries(DISCLOSURE_LABEL)) {
      const v = str(g(`fireDisclosure.${q}`));
      const detail = [...arr(g(`fireDisclosure.${q}Types`)), str(g(`fireDisclosure.${q}Amount`)), str(g(`fireDisclosure.${q}Years`)), str(g(`fireDisclosure.${q}Cycle`)), str(g(`fireDisclosure.${q}Type`)), str(g(`fireDisclosure.${q}Distance`))].filter(Boolean);
      if (v === "예") yes.push(`${label}${detail.length ? ` (${detail.join(", ")})` : ""}`);
      else if (v === "잘 모르겠음") unknown.push(label);
      else if (v === "아니오") no.push(label);
    }
    const lines = [`예: ${yes.join(" / ") || "없음"}`, `아니오: ${no.join(", ") || "없음"}`];
    if (num(g("fireDisclosure.q23"))) lines.push(`사용승인연도(응답): ${num(g("fireDisclosure.q23"))}년`);
    const points: string[] = [];
    if (unknown.length) points.push(`'잘 모르겠음' → 청약 전 재확인: ${unknown.join(", ")}`);
    const risky = ["q1", "q2", "q13", "q21"].filter((q) => str(g(`fireDisclosure.${q}`)) === "예").map((q) => DISCLOSURE_LABEL[q]);
    if (risky.length) points.push(`인수 영향 가능 항목 '예': ${risky.join(", ")} — 인수 기준 사전 확인`);
    if (str(g("fireDisclosure.q16")) === "아니오") points.push("스프링클러 미설치: 할인·인수 조건 확인");
    points.push("알릴의무는 청약 단계 공식 절차로 다시 받기(이 응답은 참고용)");
    out.push({ title: "화재 — 사전 확인 질문(참고)", lines, points });
  }

  if (modules.includes("fetal")) {
    const lines: string[] = [];
    const points: string[] = [];
    const due = str(g("fetal.dueDate"));
    const weeks = num(g("fetal.weeks"));
    if (due || weeks) lines.push(`출산 예정일 ${due ? due.replaceAll("-", ".") : "-"} · 응답 시점 ${weeks ?? "-"}주`);
    else lines.push("출산 예정일·주수: 민감정보 미동의 또는 미입력 — 상담 때 확인");
    if (str(g("fetal.multiple"))) lines.push(`태아: ${str(g("fetal.multiple"))}`);
    if (str(g("fetal.motherBirth"))) lines.push(`산모 생년월일: ${str(g("fetal.motherBirth"))!.replaceAll("-", ".")}`);
    const cov = arr(g("fetal.coverage"));
    if (cov.length) lines.push(`관심 보장: ${cov.join(", ")}`);
    if (str(g("fetal.multiple"))?.startsWith("다태아")) points.push("다태아: 인수 기준 확인");
    if (weeks) points.push("임신 주수에 따른 가입 가능 시기·특약 제한 확인 (상품별 기준 확인 필요)");
    points.push("건강 고지는 청약 단계 공식 절차로 진행");
    out.push({ title: "태아", lines, points });
  }

  return out;
}

// ── AI 전달용 비식별 요약 ──────────────────────────────────
// 화이트리스트 방식: 아래에 명시한 항목만 변환해 넣는다. 규칙이 정의되지 않은 모듈은 넣지 않는다.
// 제외: 성명·연락처·이메일·생년월일·상세주소·매장명·사업주/명의자 성함·상담 희망 일시, 그리고 민감정보 전부.

export interface DeidResult {
  text: string;
  json: Record<string, unknown>;
  excludedModules: string[];
}

export const DEID_MODULES = ["common", "fireStore", "fireHome", "fireDisclosure", "fetal"];

export function deidSummary(a: Answers, modules: string[], today = new Date()): DeidResult {
  const g = (k: string) => a[k];
  const json: Record<string, unknown> = { 형식: "비식별 상담 요약 v1" };
  const parts: string[] = [];

  const birth = str(g("common.birth"));
  const band = birth ? ageBand(manAge(birth, today)) : undefined;
  const gender = str(g("common.gender"));
  const job = str(g("common.job"));
  const jobDetail = str(g("common.jobDetail"));
  json.고객 = {
    연령대: band,
    성별: gender,
    직업: job ? scrub(job) : undefined,
    업무내용: jobDetail ? scrub(jobDetail) : undefined,
    운전: arr(g("common.driving")),
    가족: items(g("common.family")).map((f) => ({ 관계: f.relation, 연령대: f.birthYear ? ageBand(today.getFullYear() - Number(f.birthYear)) : undefined })),
    기존보험: items(g("common.insurances")).map((i) => ({ 유형: i.kind, 월보험료_만원: i.premium ? Number(i.premium) : undefined })),
  };
  parts.push(`[고객] ${[band, gender].filter(Boolean).join(" ")}${job ? `, ${scrub(job)}` : ""}${jobDetail ? ` (업무: ${scrub(jobDetail)})` : ""}`);
  const drive = arr(g("common.driving"));
  if (drive.length) parts.push(`운전: ${drive.join(", ")}`);
  const fam = (json.고객 as { 가족: { 관계?: string; 연령대?: string }[] }).가족;
  if (fam.length) parts.push(`가족: ${fam.map((f) => `${f.관계 ?? "가족"}${f.연령대 ? `(${f.연령대})` : ""}`).join(", ")}`);
  const ins = items(g("common.insurances"));
  if (ins.length) {
    const total = ins.reduce((s, i) => s + (Number(i.premium) || 0), 0);
    parts.push(`기존 보험 ${ins.length}건(${ins.map((i) => i.kind).filter(Boolean).join(", ")}), 월 합계 약 ${total}만원`);
  }

  if (modules.includes("fireStore")) {
    const p = (k: string) => g(`fireStore.${k}`);
    const d = {
      지역: province(str(p("region"))),
      업종: str(p("bizType")) ? scrub(str(p("bizType"))!) : undefined,
      음식점: str(p("isRestaurant")),
      소유구분: str(p("ownership")),
      면적_평: num(p("area")),
      위치층: str(p("storeFloor")),
      건물층수: num(p("floorsAbove")),
      구조: str(p("structure")),
      가스: str(p("gas")),
      방화문: str(p("fireDoor")),
      가액_만원: { 시설: num(p("interior")), 집기: num(p("fixtures")), 재고: num(p("stock")) },
      주류판매: str(p("alcohol")),
      회류판매: str(p("rawFood")),
      별도창고: str(p("separateSpace")),
      기존화재보험: str(p("hasFire")),
      기존만기: str(p("fireExpiry")),
    };
    json.화재_매장 = d;
    parts.push(
      `[화재·매장] ${d.지역 ?? "지역 미상"} 소재 ${d.업종 ?? "업종 미상"}, ${d.소유구분 ?? ""} ${d.면적_평 ?? "?"}평, ${d.위치층 ?? ""}, ${d.구조 ?? "구조 미상"}, 가스 ${d.가스 ?? "-"}` +
        `${d.가액_만원.시설 || d.가액_만원.집기 || d.가액_만원.재고 ? `, 가액(만원) 시설 ${d.가액_만원.시설 ?? 0}/집기 ${d.가액_만원.집기 ?? 0}/재고 ${d.가액_만원.재고 ?? 0}` : ""}` +
        `${d.음식점 === "예" ? `, 음식점(주류 ${d.주류판매 ?? "-"}, 회류 ${d.회류판매 ?? "-"})` : ""}`,
    );
  }
  if (modules.includes("fireHome")) {
    const p = (k: string) => g(`fireHome.${k}`);
    const d = {
      지역: province(str(p("region"))),
      주택유형: str(p("homeType")),
      거주형태: str(p("residence")),
      면적_평: num(p("area")),
      구조: str(p("structure")),
      공동명의: str(p("coOwned")),
      가재도구_만원: num(p("household")),
      기존화재보험: str(p("hasFire")),
    };
    json.화재_주택 = d;
    parts.push(`[화재·주택] ${d.지역 ?? "지역 미상"} ${d.주택유형 ?? ""} ${d.면적_평 ?? "?"}평, ${d.거주형태 ?? ""}${d.가재도구_만원 ? `, 가재도구 약 ${d.가재도구_만원}만원` : ""}`);
  }
  if (modules.includes("fireDisclosure")) {
    const d: Record<string, unknown> = {};
    const byAnswer: Record<string, string[]> = { 예: [], 아니오: [], "잘 모르겠음": [] };
    for (const [q, label] of Object.entries(DISCLOSURE_LABEL)) {
      const v = str(g(`fireDisclosure.${q}`));
      if (!v) continue;
      const sub = [...arr(g(`fireDisclosure.${q}Types`)), str(g(`fireDisclosure.${q}Amount`)), str(g(`fireDisclosure.${q}Years`)), str(g(`fireDisclosure.${q}Cycle`)), str(g(`fireDisclosure.${q}Type`)), str(g(`fireDisclosure.${q}Distance`))].filter(Boolean);
      d[label] = sub.length ? { 답: v, 상세: sub } : v;
      (byAnswer[v] ??= []).push(sub.length ? `${label}(${sub.join(", ")})` : label);
    }
    if (num(g("fireDisclosure.q23"))) d.사용승인연도 = num(g("fireDisclosure.q23"));
    json.화재_사전확인 = d;
    parts.push(`[화재·사전확인(참고)] 예: ${byAnswer["예"].join(", ") || "없음"} / 아니오: ${byAnswer["아니오"].join(", ") || "없음"}${byAnswer["잘 모르겠음"].length ? ` / 잘 모르겠음: ${byAnswer["잘 모르겠음"].join(", ")}` : ""}`);
  }
  if (modules.includes("fetal")) {
    const cov = arr(g("fetal.coverage"));
    json.태아 = { 관심보장: cov };
    parts.push(`[태아] 관심 보장: ${cov.join(", ") || "미응답"} (출산 예정일 등 민감정보는 제외)`);
  }

  const excludedModules = modules.filter((m) => !DEID_MODULES.includes(m));
  if (excludedModules.length) json.제외된_모듈 = excludedModules;
  json.제외_항목 = "성명·연락처·이메일·생년월일·상세주소·매장명·제3자 성함·상담 일정·건강 관련 정보";
  const text = ["※ 비식별 요약입니다. 개인을 알아볼 수 있는 정보와 건강 관련 정보는 제외했습니다.", ...parts].join("\n");
  return { text, json: JSON.parse(JSON.stringify(json)), excludedModules };
}
