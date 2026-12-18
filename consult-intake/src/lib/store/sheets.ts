// 운영 저장소: 설계사 본인 구글 드라이브의 스프레드시트.
// 스프레드시트를 서비스 계정 이메일에 '편집자'로 공유해야 한다(README 참고).
// 응답(answers)은 이미 필드 단위로 암호화된 상태로 들어온다.
import { JWT } from "google-auth-library";
import type { AiSummaryRow, LogEntry, RequestRecord, Store } from "./types";

const REQ = "requests";
const LOG = "logs";
const REQ_COLS = [
  "id",
  "tokenHash",
  "alias",
  "modules",
  "status",
  "createdAt",
  "expiresAt",
  "submittedAt",
  "retainUntil",
  "consent",
  "answers",
  "moduleVersions",
  "aiExportedAt",
] as const;
const LOG_COLS = ["at", "action", "requestId", "actor", "note"] as const;
const LAST_REQ_COL = String.fromCharCode(64 + REQ_COLS.length); // M
// AI 요약은 '다른' 스프레드시트(AI 에이전트와 공유하는 폴더에 둔 파일)에 쓴다.
const AI = "ai_summaries";
const AI_COLS = ["summaryId", "exportedAt", "text", "json"] as const;

function toRow(r: RequestRecord): string[] {
  return [
    r.id,
    r.tokenHash,
    r.alias,
    r.modules.join(","),
    r.status,
    r.createdAt,
    r.expiresAt,
    r.submittedAt ?? "",
    r.retainUntil ?? "",
    r.consent ? JSON.stringify(r.consent) : "",
    r.answers ? JSON.stringify(r.answers) : "",
    r.moduleVersions ? JSON.stringify(r.moduleVersions) : "",
    r.aiExportedAt ?? "",
  ];
}

function fromRow(row: string[]): RequestRecord {
  const g = (i: number) => (row[i] ?? "").toString();
  return {
    id: g(0),
    tokenHash: g(1),
    alias: g(2),
    modules: g(3) ? g(3).split(",") : [],
    status: g(4) as RequestRecord["status"],
    createdAt: g(5),
    expiresAt: g(6),
    submittedAt: g(7) || undefined,
    retainUntil: g(8) || undefined,
    consent: g(9) ? JSON.parse(g(9)) : undefined,
    answers: g(10) ? JSON.parse(g(10)) : undefined,
    moduleVersions: g(11) ? JSON.parse(g(11)) : undefined,
    aiExportedAt: g(12) || undefined,
  };
}

export class SheetsStore implements Store {
  private client: JWT;
  private base: string;
  private ready: Promise<Record<string, number>> | null = null;
  private aiBase: string | null;
  private aiReady: Promise<number> | null = null;

  constructor(spreadsheetId: string, serviceAccountJsonBase64: string, aiSpreadsheetId?: string) {
    const creds = JSON.parse(Buffer.from(serviceAccountJsonBase64, "base64").toString("utf8"));
    this.client = new JWT({
      email: creds.client_email,
      key: creds.private_key,
      scopes: ["https://www.googleapis.com/auth/spreadsheets"],
    });
    this.base = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}`;
    if (aiSpreadsheetId && aiSpreadsheetId === spreadsheetId) throw new Error("AI_SUMMARY_SPREADSHEET_ID는 원본 저장용 시트와 다른 파일이어야 합니다.");
    this.aiBase = aiSpreadsheetId ? `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(aiSpreadsheetId)}` : null;
  }

  private async call<T = unknown>(method: string, url: string, data?: unknown, base = this.base): Promise<T> {
    const res = await this.client.request<T>({ method: method as "GET", url: base + url, data });
    return res.data;
  }

  // ── AI 요약 시트 ──
  aiExportReady() {
    return this.aiBase !== null;
  }

  private aiSetup(): Promise<number> {
    const base = this.aiBase;
    if (!base) throw new Error("AI_SUMMARY_SPREADSHEET_ID가 설정되지 않았습니다.");
    if (!this.aiReady) {
      this.aiReady = (async () => {
        const meta = await this.call<{ sheets: { properties: { title: string; sheetId: number } }[] }>("GET", "?fields=sheets.properties(title,sheetId)", undefined, base);
        const found = meta.sheets.find((s) => s.properties.title === AI);
        if (found) return found.properties.sheetId;
        const r = await this.call<{ replies: { addSheet: { properties: { sheetId: number } } }[] }>("POST", ":batchUpdate", { requests: [{ addSheet: { properties: { title: AI } } }] }, base);
        await this.call("PUT", `/values/${AI}!A1?valueInputOption=RAW`, { values: [[...AI_COLS]] }, base);
        return r.replies[0].addSheet.properties.sheetId;
      })().catch((e) => {
        this.aiReady = null;
        throw e;
      });
    }
    return this.aiReady;
  }

  private async aiRowNumber(summaryId: string): Promise<number> {
    await this.aiSetup();
    const r = await this.call<{ values?: string[][] }>("GET", `/values/${AI}!A2:A`, undefined, this.aiBase!);
    const i = (r.values ?? []).findIndex((v) => v[0] === summaryId);
    return i < 0 ? -1 : i + 2;
  }

  async upsertAiSummary(row: AiSummaryRow) {
    const values = [[row.summaryId, row.exportedAt, row.text, row.json]];
    const n = await this.aiRowNumber(row.summaryId);
    if (n > 0) await this.call("PUT", `/values/${AI}!A${n}:D${n}?valueInputOption=RAW`, { values }, this.aiBase!);
    else await this.call("POST", `/values/${AI}!A1:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`, { values }, this.aiBase!);
  }

  async deleteAiSummary(summaryId: string) {
    if (!this.aiBase) return false;
    const sheetId = await this.aiSetup();
    const n = await this.aiRowNumber(summaryId);
    if (n < 0) return false;
    await this.call("POST", ":batchUpdate", { requests: [{ deleteDimension: { range: { sheetId, dimension: "ROWS", startIndex: n - 1, endIndex: n } } }] }, this.aiBase);
    return true;
  }

  /** 탭이 없으면 만들고 헤더를 쓴다. 탭 이름 → sheetId */
  private setup(): Promise<Record<string, number>> {
    if (!this.ready) {
      this.ready = (async () => {
        const meta = await this.call<{ sheets: { properties: { title: string; sheetId: number } }[] }>(
          "GET",
          "?fields=sheets.properties(title,sheetId)",
        );
        const ids: Record<string, number> = {};
        for (const s of meta.sheets) ids[s.properties.title] = s.properties.sheetId;
        const missing = [REQ, LOG].filter((t) => ids[t] === undefined);
        if (missing.length) {
          const r = await this.call<{ replies: { addSheet: { properties: { title: string; sheetId: number } } }[] }>(
            "POST",
            ":batchUpdate",
            { requests: missing.map((title) => ({ addSheet: { properties: { title } } })) },
          );
          for (const rep of r.replies) ids[rep.addSheet.properties.title] = rep.addSheet.properties.sheetId;
          for (const t of missing) {
            const cols = t === REQ ? REQ_COLS : LOG_COLS;
            await this.call("PUT", `/values/${t}!A1?valueInputOption=RAW`, { values: [[...cols]] });
          }
        }
        return ids;
      })().catch((e) => {
        this.ready = null;
        throw e;
      });
    }
    return this.ready;
  }

  private async rows(): Promise<string[][]> {
    await this.setup();
    const r = await this.call<{ values?: string[][] }>("GET", `/values/${REQ}!A2:${LAST_REQ_COL}?valueRenderOption=UNFORMATTED_VALUE`);
    return r.values ?? [];
  }

  private async rowNumberOf(id: string): Promise<number> {
    const rows = await this.rows();
    const i = rows.findIndex((r) => r[0] === id);
    if (i < 0) throw new Error("요청을 찾을 수 없습니다.");
    return i + 2; // 헤더 1행 + 0-index
  }

  async listRequests() {
    return (await this.rows()).filter((r) => r[0]).map(fromRow);
  }
  async getRequest(id: string) {
    return (await this.listRequests()).find((r) => r.id === id) ?? null;
  }
  async findByTokenHash(hash: string) {
    return (await this.listRequests()).find((r) => r.tokenHash === hash) ?? null;
  }
  async createRequest(r: RequestRecord) {
    await this.setup();
    await this.call("POST", `/values/${REQ}!A1:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`, { values: [toRow(r)] });
  }
  async updateRequest(r: RequestRecord) {
    const n = await this.rowNumberOf(r.id);
    await this.call("PUT", `/values/${REQ}!A${n}:${LAST_REQ_COL}${n}?valueInputOption=RAW`, { values: [toRow(r)] });
  }
  async deleteRequest(id: string) {
    const ids = await this.setup();
    const n = await this.rowNumberOf(id);
    await this.call("POST", ":batchUpdate", {
      requests: [{ deleteDimension: { range: { sheetId: ids[REQ], dimension: "ROWS", startIndex: n - 1, endIndex: n } } }],
    });
  }
  async appendLog(e: LogEntry) {
    await this.setup();
    await this.call("POST", `/values/${LOG}!A1:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`, {
      values: [[e.at, e.action, e.requestId, e.actor, e.note ?? ""]],
    });
  }
  async listLogs(limit = 200) {
    await this.setup();
    const r = await this.call<{ values?: string[][] }>("GET", `/values/${LOG}!A2:E`);
    return (r.values ?? [])
      .slice(-limit)
      .reverse()
      .map((v) => ({ at: v[0], action: v[1] as LogEntry["action"], requestId: v[2], actor: v[3], note: v[4] || undefined }));
  }
}
