// 모듈 스키마 타입. modules/*.yaml 파일이 이 형태를 따른다.

export type FieldType =
  | "text"
  | "textarea"
  | "tel"
  | "email"
  | "date"
  | "month"
  | "number"
  | "radio"
  | "select"
  | "checkbox"
  | "yesno"
  | "repeat";

export interface ShowIf {
  /** 같은 모듈 안의(앞쪽) 필드 id */
  field: string;
  equals?: string;
  in?: string[];
  /** checkbox 필드가 이 값을 포함할 때 */
  includes?: string;
}

export interface FieldDef {
  id: string;
  label: string;
  type: FieldType;
  required?: boolean;
  options?: string[];
  help?: string;
  placeholder?: string;
  unit?: string;
  min?: number;
  max?: number;
  maxLength?: number;
  /** 민감정보(건강 등): 별도 동의를 받은 경우에만 노출. 기본 비활성. */
  sensitive?: boolean;
  /** 동의 화면 '항목'에 표시할 짧은 명칭(없으면 label 사용) */
  item?: string;
  /** 수집 목적 (동의 화면·문서화에 사용) */
  purpose: string;
  showIf?: ShowIf;
  /** yesno에 '잘 모르겠음' 선택지 추가 */
  allowUnknown?: boolean;
  /** repeat 전용: 하위 필드 */
  fields?: FieldDef[];
  /** repeat 전용: 최대 항목 수 */
  maxItems?: number;
}

export interface SectionDef {
  title: string;
  description?: string;
  notice?: string;
  showIf?: ShowIf;
  fields: FieldDef[];
}

export interface ModuleDef {
  id: string;
  title: string;
  version: number;
  order: number;
  /** 관리자 화면 설명 */
  description?: string;
  /** 고객 화면 모듈 상단 안내 */
  notice?: string;
  /** true면 항상 포함(공통 모듈) */
  locked?: boolean;
  /** false면 비활성(목록에 안 보임) */
  enabled?: boolean;
  /** 지정하면 이 모듈의 모든 필드를 동의 화면에서 이 한 항목으로 표시 */
  consentItem?: string;
  /** 민감정보 동의가 없을 때 보여줄 안내 */
  sensitiveHint?: string;
  sections: SectionDef[];
}

export type ConsentKind = "required" | "optional" | "sensitive";

export interface ConsentChoice {
  required: boolean;
  optional: boolean;
  sensitive: boolean;
}

export type AnswerValue = string | string[] | Record<string, string>[];
export type Answers = Record<string, AnswerValue>;
