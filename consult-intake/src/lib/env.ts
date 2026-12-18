import "server-only";

function int(v: string | undefined, d: number): number {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : d;
}

export const isProd = () => process.env.NODE_ENV === "production";

export function retentionDays(): number {
  return int(process.env.RETENTION_DAYS, 180);
}

export function linkDefaultDays(): number {
  return int(process.env.LINK_DEFAULT_DAYS, 7);
}

export interface Planner {
  title: string;
  name: string;
  phone: string;
  /** 화면 표기: "보험설계사 홍길동" */
  display: string;
}

export function planner(): Planner {
  const title = process.env.PLANNER_TITLE || "보험설계사";
  const name = process.env.PLANNER_NAME || "담당 설계사";
  const phone = process.env.PLANNER_PHONE || "";
  return { title, name, phone, display: `${title} ${name}` };
}

export function appUrl(): string {
  const u = process.env.APP_URL || process.env.NEXTAUTH_URL;
  if (!u) {
    if (isProd()) throw new Error("APP_URL 환경변수가 필요합니다.");
    return "http://localhost:3000";
  }
  return u.replace(/\/$/, "");
}

export function adminEmail(): string {
  return (process.env.ADMIN_EMAIL || "").trim().toLowerCase();
}

/** 개발 전용 로그인 생략. production 빌드에서는 항상 false. */
export function devBypass(): boolean {
  return !isProd() && process.env.DEV_ADMIN_BYPASS === "1";
}
