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
}

export type LogAction =
  | "create"
  | "reissue"
  | "submit"
  | "view"
  | "destroy"
  | "auto_purge"
  | "expired_cleanup"
  | "mail_failed";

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
}
