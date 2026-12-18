// 입력값 정리·검증. 고객 브라우저와 서버가 같은 로직을 쓴다(순수 함수, fs 사용 금지).
import type {
  AnswerValue,
  Answers,
  ConsentChoice,
  ConsentKind,
  FieldDef,
  ModuleDef,
  SectionDef,
  ShowIf,
} from "./schema-types";

export const YES = "예";
export const NO = "아니오";
export const UNKNOWN = "잘 모르겠음";

export function answerKey(moduleId: string, fieldId: string): string {
  return `${moduleId}.${fieldId}`;
}

export function consentKindOf(field: FieldDef): ConsentKind {
  if (field.sensitive) return "sensitive";
  if (field.required) return "required";
  return "optional";
}

export function choiceOptions(field: FieldDef): string[] {
  if (field.type === "yesno") return field.allowUnknown ? [YES, NO, UNKNOWN] : [YES, NO];
  return field.options ?? [];
}

export function isEmpty(v: unknown): boolean {
  if (v === undefined || v === null) return true;
  if (typeof v === "string") return v.trim() === "";
  if (Array.isArray(v)) return v.length === 0;
  return false;
}

function evalShowIf(cond: ShowIf | undefined, values: Record<string, unknown>): boolean {
  if (!cond) return true;
  const v = values[cond.field];
  if (cond.equals !== undefined) return v === cond.equals;
  if (cond.in) return typeof v === "string" && cond.in.includes(v);
  if (cond.includes !== undefined) return Array.isArray(v) && v.includes(cond.includes);
  return !isEmpty(v);
}

const TEL_RE = /^01[016789]\d{7,8}$/;
const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MONTH_RE = /^\d{4}-\d{2}$/;

/** 사람에게 보여줄 날짜 입력 형식(YYYY.MM.DD) ↔ 저장 형식(YYYY-MM-DD) */
export function digitsOnly(s: string): string {
  return s.replace(/\D/g, "");
}

export function formatDateInput(raw: string): string {
  const d = digitsOnly(raw).slice(0, 8);
  if (d.length <= 4) return d;
  if (d.length <= 6) return `${d.slice(0, 4)}.${d.slice(4)}`;
  return `${d.slice(0, 4)}.${d.slice(4, 6)}.${d.slice(6)}`;
}

export function formatMonthInput(raw: string): string {
  const d = digitsOnly(raw).slice(0, 6);
  return d.length <= 4 ? d : `${d.slice(0, 4)}.${d.slice(4)}`;
}

export function formatTelInput(raw: string): string {
  const d = digitsOnly(raw).slice(0, 11);
  if (d.length <= 3) return d;
  if (d.length <= 7) return `${d.slice(0, 3)}-${d.slice(3)}`;
  if (d.length === 10) return `${d.slice(0, 3)}-${d.slice(3, 6)}-${d.slice(6)}`;
  return `${d.slice(0, 3)}-${d.slice(3, 7)}-${d.slice(7)}`;
}

function emptyMessage(field: FieldDef): string {
  switch (field.type) {
    case "radio":
    case "select":
    case "yesno":
      return "하나를 선택해 주세요.";
    case "checkbox":
      return "해당하는 항목을 하나 이상 선택해 주세요.";
    case "repeat":
      return "한 건 이상 추가해 주세요.";
    case "tel":
      return "휴대폰 번호를 입력해 주세요. (예: 01012345678)";
    case "date":
      return "8자리 숫자로 입력해 주세요. (예: 19850301)";
    case "month":
      return "6자리 숫자로 입력해 주세요. (예: 202705)";
    case "number":
      return "숫자로 입력해 주세요.";
    default:
      return "내용을 입력해 주세요.";
  }
}

function validDate(s: string): boolean {
  if (!DATE_RE.test(s)) return false;
  const d = new Date(s + "T00:00:00Z");
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

/** 단일 값 검증. 반환: [정리된 값 | undefined(빈 값), 오류 메시지 | null] */
export function checkValue(field: FieldDef, raw: unknown): [AnswerValue | undefined, string | null] {
  const req = !!field.required && !field.sensitive;

  if (field.type === "checkbox") {
    const arr = Array.isArray(raw) ? raw.filter((x): x is string => typeof x === "string") : [];
    const opts = choiceOptions(field);
    const clean = opts.filter((o) => arr.includes(o)); // 옵션 순서로 정렬, 허용값만
    if (arr.length !== clean.length) return [undefined, "선택지에 없는 값이 있습니다."];
    if (clean.length === 0) return [undefined, req ? emptyMessage(field) : null];
    return [clean, null];
  }

  if (field.type === "repeat") {
    const arr = Array.isArray(raw) ? raw : [];
    const max = field.maxItems ?? 10;
    if (arr.length > max) return [undefined, `최대 ${max}개까지 입력할 수 있습니다.`];
    const items: Record<string, string>[] = [];
    for (const item of arr) {
      if (!item || typeof item !== "object") continue;
      const out: Record<string, string> = {};
      for (const sub of field.fields ?? []) {
        const [v, err] = checkValue({ ...sub, required: false }, (item as Record<string, unknown>)[sub.id]);
        if (err) return [undefined, `${sub.label}: ${err}`];
        if (typeof v === "string") out[sub.id] = v;
      }
      if (Object.keys(out).length > 0) items.push(out);
    }
    if (items.length === 0) return [undefined, req ? emptyMessage(field) : null];
    return [items, null];
  }

  const s = typeof raw === "string" ? raw.trim() : typeof raw === "number" ? String(raw) : "";
  if (s === "") return [undefined, req ? emptyMessage(field) : null];

  const maxLen = field.maxLength ?? (field.type === "textarea" ? 1000 : 200);
  if (s.length > maxLen) return [undefined, `${maxLen}자 이내로 입력해 주세요.`];

  switch (field.type) {
    case "tel": {
      const d = digitsOnly(s);
      if (!TEL_RE.test(d)) return [undefined, "휴대폰 번호 10~11자리를 확인해 주세요. (예: 01012345678)"];
      return [formatTelInput(d), null];
    }
    case "email":
      if (!EMAIL_RE.test(s)) return [undefined, "이메일 주소를 확인해 주세요. (예: name@example.com)"];
      return [s, null];
    case "date": {
      const d = digitsOnly(s);
      const iso = d.length === 8 ? `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6)}` : "";
      if (!validDate(iso) || Number(d.slice(0, 4)) < 1900 || Number(d.slice(0, 4)) > 2100)
        return [undefined, "날짜를 8자리 숫자로 확인해 주세요. (예: 19850301)"];
      return [iso, null];
    }
    case "month": {
      const d = digitsOnly(s);
      const iso = d.length === 6 ? `${d.slice(0, 4)}-${d.slice(4)}` : "";
      if (!MONTH_RE.test(iso) || Number(d.slice(4)) < 1 || Number(d.slice(4)) > 12)
        return [undefined, "연·월을 6자리 숫자로 확인해 주세요. (예: 202705)"];
      return [iso, null];
    }
    case "number": {
      const n = Number(s.replace(/[,\s]/g, ""));
      if (!Number.isFinite(n)) return [undefined, "숫자로 입력해 주세요."];
      if (field.min !== undefined && n < field.min) return [undefined, `${field.min} 이상으로 입력해 주세요.`];
      if (field.max !== undefined && n > field.max) return [undefined, `${field.max} 이하로 입력해 주세요.`];
      return [String(n), null];
    }
    case "radio":
    case "select":
    case "yesno":
      if (!choiceOptions(field).includes(s)) return [undefined, "보기 중에서 하나를 선택해 주세요."];
      return [s, null];
    default:
      return [s, null];
  }
}

export interface ProcessResult {
  values: Answers;
  errors: Record<string, string>;
}

/**
 * 선택된 모듈 기준으로 입력값을 정리한다.
 * - 동의하지 않은 범주(선택/민감)의 필드, 조건(showIf)상 숨겨진 필드, 정의되지 않은 키는 모두 버린다.
 * - 따라서 민감정보 동의가 없으면 민감 필드는 서버에 절대 저장되지 않는다.
 */
export function processAnswers(modules: ModuleDef[], consent: ConsentChoice, raw: Record<string, unknown>): ProcessResult {
  const values: Answers = {};
  const errors: Record<string, string> = {};
  for (const m of modules) {
    const local: Record<string, unknown> = {};
    for (const sec of m.sections) {
      if (!evalShowIf(sec.showIf, local)) continue;
      for (const f of sec.fields) {
        if (!consent[consentKindOf(f)]) continue;
        if (!evalShowIf(f.showIf, local)) continue;
        const key = answerKey(m.id, f.id);
        const [v, err] = checkValue(f, raw[key]);
        if (err) errors[key] = err;
        if (v !== undefined) {
          values[key] = v;
          local[f.id] = v;
        }
      }
    }
  }
  return { values, errors };
}

/** 현재 입력·동의 상태에서 화면에 보여야 할 필드 목록 */
export function visibleFields(m: ModuleDef, sec: SectionDef, consent: ConsentChoice, answers: Record<string, unknown>): FieldDef[] {
  const { values } = processAnswers([{ ...m }], consent, answers);
  const local: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(values)) if (k.startsWith(m.id + ".")) local[k.slice(m.id.length + 1)] = v;
  if (!evalShowIf(sec.showIf, local)) return [];
  return sec.fields.filter((f) => consent[consentKindOf(f)] && evalShowIf(f.showIf, local));
}
