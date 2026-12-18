// 개발·테스트 전용 저장소(.data/store.json). 운영(production)에서는 사용할 수 없다.
import fs from "node:fs";
import path from "node:path";
import type { AiSummaryRow, LogEntry, RequestRecord, Store } from "./types";

interface Data {
  requests: RequestRecord[];
  logs: LogEntry[];
  /** 운영에서는 별도 스프레드시트에 해당 */
  aiSummaries?: AiSummaryRow[];
}

export class FileStore implements Store {
  private file: string;
  private queue: Promise<unknown> = Promise.resolve();

  constructor(dir: string) {
    fs.mkdirSync(dir, { recursive: true });
    this.file = path.join(dir, "store.json");
  }

  private read(): Data {
    if (!fs.existsSync(this.file)) return { requests: [], logs: [] };
    return JSON.parse(fs.readFileSync(this.file, "utf8")) as Data;
  }

  private write(d: Data) {
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    fs.writeFileSync(this.file, JSON.stringify(d, null, 2));
  }

  /** 쓰기 작업을 순서대로 실행 */
  private tx<T>(fn: (d: Data) => T): Promise<T> {
    const run = this.queue.then(() => {
      const d = this.read();
      const out = fn(d);
      this.write(d);
      return out;
    });
    this.queue = run.catch(() => undefined);
    return run;
  }

  async listRequests() {
    return this.read().requests;
  }
  async getRequest(id: string) {
    return this.read().requests.find((r) => r.id === id) ?? null;
  }
  async findByTokenHash(hash: string) {
    return this.read().requests.find((r) => r.tokenHash === hash) ?? null;
  }
  createRequest(r: RequestRecord) {
    return this.tx((d) => void d.requests.push(r));
  }
  updateRequest(r: RequestRecord) {
    return this.tx((d) => {
      const i = d.requests.findIndex((x) => x.id === r.id);
      if (i < 0) throw new Error("요청을 찾을 수 없습니다.");
      d.requests[i] = r;
    });
  }
  deleteRequest(id: string) {
    return this.tx((d) => void (d.requests = d.requests.filter((r) => r.id !== id)));
  }
  appendLog(e: LogEntry) {
    return this.tx((d) => void d.logs.push(e));
  }
  async listLogs(limit = 200) {
    return this.read().logs.slice(-limit).reverse();
  }
  aiExportReady() {
    return true;
  }
  upsertAiSummary(row: AiSummaryRow) {
    return this.tx((d) => {
      const list = (d.aiSummaries ??= []);
      const i = list.findIndex((x) => x.summaryId === row.summaryId);
      if (i >= 0) list[i] = row;
      else list.push(row);
    });
  }
  deleteAiSummary(summaryId: string) {
    return this.tx((d) => {
      const before = d.aiSummaries?.length ?? 0;
      d.aiSummaries = (d.aiSummaries ?? []).filter((x) => x.summaryId !== summaryId);
      return d.aiSummaries.length < before;
    });
  }
  /** 테스트용 */
  async listAiSummaries() {
    return this.read().aiSummaries ?? [];
  }
}
