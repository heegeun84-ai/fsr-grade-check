import "server-only";
import path from "node:path";
import { FileStore } from "./file";
import { SheetsStore } from "./sheets";
import type { Store } from "./types";

let store: Store | null = null;

export function getStore(): Store {
  if (store) return store;
  const driver = process.env.STORE_DRIVER || (process.env.SHEETS_SPREADSHEET_ID ? "sheets" : "file");
  if (driver === "sheets") {
    const id = process.env.SHEETS_SPREADSHEET_ID;
    const sa = process.env.GOOGLE_SERVICE_ACCOUNT_JSON_BASE64;
    if (!id || !sa) throw new Error("SHEETS_SPREADSHEET_ID, GOOGLE_SERVICE_ACCOUNT_JSON_BASE64 환경변수가 필요합니다.");
    store = new SheetsStore(id, sa, process.env.AI_SUMMARY_SPREADSHEET_ID || undefined);
  } else {
    if (process.env.NODE_ENV === "production") throw new Error("운영 환경에서는 STORE_DRIVER=sheets 만 사용할 수 있습니다.");
    store = new FileStore(process.env.FILE_STORE_DIR || path.join(process.cwd(), ".data"));
  }
  return store;
}

/** 테스트용 */
export function setStore(s: Store | null) {
  store = s;
}

export type { Store } from "./types";
