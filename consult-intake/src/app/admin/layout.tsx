import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { devBypass } from "@/lib/env";

export const dynamic = "force-dynamic";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  await requireAdmin();
  return (
    <div className="wrap-wide">
      <header className="admin-head">
        <b>상담 정보 관리</b>
        <nav className="admin-nav">
          <Link href="/admin">요청 목록</Link>
          <Link href="/admin/new">새 요청 만들기</Link>
          <Link href="/admin/logs">접근·파기 기록</Link>
          {!devBypass() && <a href="/api/auth/signout">로그아웃</a>}
        </nav>
      </header>
      {devBypass() && <div className="notice">개발 모드: 로그인 생략 중(운영 배포에서는 동작하지 않음). 가상 데이터만 사용하세요.</div>}
      {children}
    </div>
  );
}
