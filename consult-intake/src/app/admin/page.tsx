import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { listRequests, purgeExpired, selectableModules } from "@/lib/service";

export const dynamic = "force-dynamic";

const d = (iso?: string) =>
  iso ? new Intl.DateTimeFormat("ko-KR", { dateStyle: "short", timeStyle: "short", timeZone: "Asia/Seoul" }).format(new Date(iso)) : "-";

export default async function AdminHome({ searchParams }: { searchParams: Promise<{ destroyed?: string }> }) {
  const actor = await requireAdmin();
  // 크론이 실패해도 관리자 화면을 열 때마다 보관기간 경과 데이터를 파기한다(이중 안전장치).
  const purge = await purgeExpired(actor);
  const sp = await searchParams;
  const reqs = await listRequests();
  const titles = Object.fromEntries(selectableModules().map((m) => [m.id, m.title]));
  const now = Date.now();

  return (
    <main>
      {sp.destroyed && <div className="notice">파기했습니다. 파기 이력은 '접근·파기 기록'에서 확인할 수 있습니다.</div>}
      {purge.purged + purge.cleaned > 0 && (
        <div className="notice">보관기간이 지난 {purge.purged}건, 만료된 미제출 링크 {purge.cleaned}건을 자동 파기했습니다.</div>
      )}
      <div className="card" style={{ padding: 0, overflowX: "auto" }}>
        <table className="list">
          <thead>
            <tr>
              <th>별칭</th>
              <th>상태</th>
              <th>상담 유형</th>
              <th>만든 날 / 링크 만료</th>
              <th>제출 / 자동 파기 예정</th>
            </tr>
          </thead>
          <tbody>
            {reqs.length === 0 && (
              <tr>
                <td colSpan={5} className="muted">아직 요청이 없습니다. <Link href="/admin/new">새 요청 만들기</Link></td>
              </tr>
            )}
            {reqs.map((r) => {
              const expired = r.status === "pending" && Date.parse(r.expiresAt) < now;
              return (
                <tr key={r.id}>
                  <td>{r.status === "submitted" ? <Link href={`/admin/r/${r.id}`}>{r.alias}</Link> : r.alias}</td>
                  <td>
                    {r.status === "submitted" ? (
                      <span className="badge b-submitted">제출됨</span>
                    ) : expired ? (
                      <span className="badge b-expired">만료</span>
                    ) : (
                      <span className="badge b-pending">대기</span>
                    )}
                  </td>
                  <td className="small">{r.modules.map((m) => titles[m] ?? m).join(", ")}</td>
                  <td className="small">{d(r.createdAt)}<br />{d(r.expiresAt)}</td>
                  <td className="small">{d(r.submittedAt)}<br />{d(r.retainUntil)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="muted small">제출된 요청은 별칭을 눌러 열람합니다. 열람·파기는 모두 기록됩니다.</p>
    </main>
  );
}
