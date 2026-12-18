import type { AnswerValue, FieldDef } from "./schema-types";

/** 화면 표시용 값 문자열 (고객 확인 화면·관리자 열람 공용) */
export function formatValue(field: Pick<FieldDef, "type" | "unit" | "fields">, v: AnswerValue | undefined): string {
  if (v === undefined) return "";
  if (field.type === "repeat" && Array.isArray(v)) {
    return (v as Record<string, string>[])
      .map((item) =>
        (field.fields ?? [])
          .filter((s) => item[s.id])
          .map((s) => (s.unit ? `${item[s.id]}${s.unit}` : s.label.includes("만원") ? `월 ${item[s.id]}만원` : s.label.includes("연도") ? `${item[s.id]}년생` : item[s.id]))
          .join(" · "),
      )
      .join("\n");
  }
  if (Array.isArray(v)) return (v as string[]).join(", ");
  if (field.type === "date" && /^\d{4}-\d{2}-\d{2}$/.test(String(v))) return String(v).replaceAll("-", ".");
  if (field.type === "month" && /^\d{4}-\d{2}$/.test(String(v))) return String(v).replace("-", ".");
  if (field.type === "number" && field.unit) return `${Number(v).toLocaleString("ko-KR")}${field.unit}`;
  return String(v);
}
