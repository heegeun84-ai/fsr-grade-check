import "server-only";
import fs from "node:fs";
import path from "node:path";
import nodemailer from "nodemailer";
import { adminEmail, appUrl } from "./env";

export interface Mail {
  to: string;
  subject: string;
  text: string;
}

/** 제출 알림 메일. 제목·본문에 개인정보(별칭 포함)를 넣지 않는다. 요청 id와 관리자 링크만. */
export function submissionMail(requestId: string, now = new Date()): Omit<Mail, "to"> {
  const when = new Intl.DateTimeFormat("ko-KR", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Seoul" }).format(now);
  return {
    subject: "[상담 정보 접수] 새 제출 1건",
    text: [
      "새로운 상담 정보가 제출되었습니다.",
      `접수 시각: ${when}`,
      "",
      "관리자 화면에서 확인해 주세요(로그인 필요):",
      `${appUrl()}/admin/r/${requestId}`,
      "",
      "※ 이 메일에는 개인정보가 포함되어 있지 않습니다.",
    ].join("\n"),
  };
}

export async function sendMail(mail: Omit<Mail, "to">): Promise<void> {
  const to = process.env.NOTIFY_TO || adminEmail();
  const user = process.env.GMAIL_USER;
  const pass = process.env.GMAIL_APP_PASSWORD;
  if (!user || !pass) {
    if (process.env.NODE_ENV === "production") throw new Error("GMAIL_USER, GMAIL_APP_PASSWORD 환경변수가 필요합니다.");
    // 개발 모드: 실제 발송 대신 파일에 기록
    const dir = process.env.FILE_STORE_DIR || path.join(process.cwd(), ".data");
    fs.mkdirSync(dir, { recursive: true });
    fs.appendFileSync(path.join(dir, "outbox.jsonl"), JSON.stringify({ to, ...mail, at: new Date().toISOString() }) + "\n");
    return;
  }
  const transport = nodemailer.createTransport({ host: "smtp.gmail.com", port: 465, secure: true, auth: { user, pass } });
  await transport.sendMail({ from: user, to, subject: mail.subject, text: mail.text });
}
