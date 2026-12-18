export type RequestStatus = "pending" | "submitted";

export interface ConsentRecord {
  version: string;
  textHash: string;
  /** 서버 기준 동의 일시(ISO) */
  agreedAt: string;
  required: boolean;
  optional: boolean;
  sensitive: boolean;
}

export interface RequestRecord {
  id: string;
  /** 링크 토큰의 HMAC (원문 토큰은 저장하지 않음) */
  tokenHash: string;
  /** 설계사가 붙인 별칭(예: A고객). 실명 사용 금지 */
  alias: string;
  modules: string[];
  status: RequestStatus;
  createdAt: string;
  expiresAt: string;
  submittedAt?: string;
  /** 이 시각이 지나면 자동 파기 */
  retainUntil?: string;
  consent?: ConsentRecord;
  /** 필드 키 → 암호문(필드 단위 암호화) */
  answers?: Record<string, string>;
  moduleVersions?: Record<string, number>;
  /** AI용 비식별 요약을 내보낸 시각(ISO). 파기 시 AI 요약도 함께 삭제한다. */
  aiExportedAt?: string;
}

/** AI 에이전트 공유용 시트의 한 행(비식별 요약만) */
export interface AiSummaryRow {
  summaryId: string;
  exportedAt: string;
  text: string;
  json: string;
}

export type LogAction =
  | "create"
  | "reissue"
  | "submit"
  | "view"
  | "destroy"
  | "auto_purge"
  | "expired_cleanup"
  | "mail_failed"
  | "ai_export";

/** 접근·파기 이력. 개인정보(별칭 포함)는 남기지 않고 요청 id만 기록한다. */
export interface LogEntry {
  at: string;
  action: LogAction;
  requestId: string;
  actor: string;
  note?: string;
}

export interface Store {
  listRequests(): Promise<RequestRecord[]>;
  getRequest(id: string): Promise<RequestRecord | null>;
  findByTokenHash(hash: string): Promise<RequestRecord | null>;
  createRequest(r: RequestRecord): Promise<void>;
  updateRequest(r: RequestRecord): Promise<void>;
  deleteRequest(id: string): Promise<void>;
  appendLog(e: LogEntry): Promise<void>;
  listLogs(limit?: number): Promise<LogEntry[]>;
  /** AI 요약 저장소를 쓸 수 있는지(운영: AI_SUMMARY_SPREADSHEET_ID 설정 여부) */
  aiExportReady(): boolean;
  upsertAiSummary(row: AiSummaryRow): Promise<void>;
  /** 있으면 지우고 true. 없거나 AI 저장소 미설정이면 false */
  deleteAiSummary(summaryId: string): Promise<boolean>;
}
