import { listLogs } from "@/lib/service";

export const dynamic = "force-dynamic";

const LABEL: Record<string, string> = {
  create: "링크 생성",
  reissue: "링크 재발급",
  ai_export: "AI 요약 내보내기",
  submit: "고객 제출",
  view: "열람",
  destroy: "수동 파기",
  auto_purge: "자동 파기(보관기간 만료)",
  expired_cleanup: "만료 링크 정리",
  mail_failed: "알림 메일 실패",
};

const d = (iso: string) => new Intl.DateTimeFormat("ko-KR", { dateStyle: "short", timeStyle: "medium", timeZone: "Asia/Seoul" }).format(new Date(iso));

export default async function LogsPage() {
  const logs = await listLogs(300);
  return (
    <main>
      <div className="page-head"><h1>접근·파기 기록</h1></div>
      <div className="table-card" style={{ overflowX: "auto" }}>
      <table className="list">
        <thead>
          <tr><th>일시</th><th>구분</th><th>요청 ID</th><th>행위자</th><th>비고</th></tr>
        </thead>
        <tbody>
          {logs.length === 0 && <tr><td colSpan={5} className="muted">기록이 없습니다.</td></tr>}
          {logs.map((l, i) => (
            <tr key={i}>
              <td className="small">{d(l.at)}</td>
              <td>{LABEL[l.action] ?? l.action}</td>
              <td className="small"><code>{l.requestId}</code></td>
              <td className="small">{l.actor}</td>
              <td className="small">{l.note ?? ""}</td>
            </tr>
          ))}
        </tbody>
      </table>
      </div>
    </main>
  );
}
