import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { linkDefaultDays } from "@/lib/env";
import { formatValue } from "@/lib/format";
import { listRequests, purgeExpired, selectableModules, viewRequest } from "@/lib/service";
import AdminConsole, { type Row } from "./AdminConsole";
import AiSummaryCard from "./AiSummaryCard";
import DestroyConfirm from "./DestroyConfirm";

export const dynamic = "force-dynamic";

const dt = (iso?: string) =>
  iso ? new Intl.DateTimeFormat("ko-KR", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Seoul" }).format(new Date(iso)) : "-";

async function Drawer({ id, actor }: { id: string; actor: string }) {
  const res = await viewRequest(id, actor); // 열람 기록이 남는다
  if (!res || res.record.status !== "submitted")
    return (
      <>
        <div className="drawer-head"><h2>요청을 찾을 수 없습니다</h2><Link className="btn btn-secondary btn-sm" href="/admin" scroll={false}>닫기</Link></div>
        <div className="drawer-body"><p className="muted">이미 파기되었거나 아직 제출되지 않은 요청입니다.</p></div>
      </>
    );
  const { record: r, view, prep, deid } = res;
  const c = r.consent;
  return (
    <>
      <div className="drawer-head">
        <div>
          <h2>{r.alias}</h2>
          <div className="hint" style={{ marginTop: 2 }}>제출 {dt(r.submittedAt)} · 자동 파기 예정 {dt(r.retainUntil)}</div>
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <DestroyConfirm id={r.id} alias={r.alias} retainUntil={r.retainUntil} />
          <Link className="btn btn-secondary btn-sm" href="/admin" scroll={false}>닫기</Link>
        </div>
      </div>
      <div className="drawer-body">
        <section className="card prep-card">
          <div className="card-head">
            <h3 className="h2">상담 준비 요약</h3>
            <span className="badge b-info">자동 정리 · 참고용</span>
          </div>
          {prep.map((s) => (
            <div key={s.title} className="prep-sec">
              <div className="sec-title">{s.title}</div>
              <ul className="prep-lines">
                {s.lines.map((l, i) => (
                  <li key={i} className={l.startsWith("  - ") ? "prep-sub" : undefined}>{l.replace(/^  - /, "")}</li>
                ))}
              </ul>
              {s.points.length > 0 && (
                <ul className="prep-points">
                  {s.points.map((p, i) => <li key={i}>{p}</li>)}
                </ul>
              )}
            </div>
          ))}
          <p className="hint">고객 응답을 규칙에 따라 정리한 것이에요. 인수 가능 여부·보험료 판단이 아니며, 고지는 청약 단계 공식 절차로 다시 받아야 해요.</p>
        </section>
        {deid && <AiSummaryCard id={r.id} text={deid.text} excludedModules={deid.excludedModules} exportReady={res.aiExportReady} exportedAt={r.aiExportedAt} />}
        <section className="card">
          <h3 className="h2">동의 내역</h3>
          <dl className="kv">
            <dt>동의 일시</dt><dd>{dt(c?.agreedAt)}</dd>
            <dt>동의 문구 버전</dt><dd>{c ? `${c.version} (해시 ${c.textHash.slice(0, 12)}…)` : "-"}</dd>
            <dt>범위</dt><dd>필수 {c?.required ? "동의" : "-"} · 선택 {c?.optional ? "동의" : "미동의"} · 민감정보 {c?.sensitive ? "동의" : "미동의"}</dd>
          </dl>
        </section>
        {view.map((m) => (
          <section className="card" key={m.id}>
            <h3 className="h2">{m.title}</h3>
            {m.sections.map((s) => (
              <div key={s.title}>
                <div className="sec-title">{s.title}</div>
                <dl className="kv">
                  {s.rows.map((row) => (
                    <div key={row.label} style={{ display: "contents" }}>
                      <dt>{row.label} {row.sensitive && <span className="badge b-sens">민감</span>}</dt>
                      <dd>{formatValue(row.field, row.value)}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            ))}
          </section>
        ))}
        <p className="hint">이 화면을 열 때마다 열람 기록이 남아요. 개인정보 보호를 위해 인쇄는 지원하지 않아요.</p>
      </div>
    </>
  );
}

export default async function AdminHome({ searchParams }: { searchParams: Promise<{ destroyed?: string; view?: string; new?: string }> }) {
  const actor = await requireAdmin();
  // 크론이 실패해도 관리자 화면을 열 때마다 보관기간 경과 데이터를 파기한다(이중 안전장치).
  const purge = await purgeExpired(actor);
  const sp = await searchParams;
  const titles = Object.fromEntries(selectableModules().map((m) => [m.id, m.title.replace("화재보험 — ", "화재·")]));
  const now = Date.now();
  const rows: Row[] = (await listRequests()).map((r) => ({
    id: r.id,
    alias: r.alias,
    status: r.status === "submitted" ? "submitted" : Date.parse(r.expiresAt) < now ? "expired" : "pending",
    modules: r.modules.filter((m) => m !== "common").map((m) => titles[m] ?? m).join(", ") || "기본 정보만",
    createdAt: r.createdAt,
    expiresAt: r.expiresAt,
    submittedAt: r.submittedAt,
    retainUntil: r.retainUntil,
  }));
  const flash = sp.destroyed
    ? "파기했습니다. 파기 이력은 '접근·파기 기록'에서 확인할 수 있습니다."
    : purge.purged + purge.cleaned > 0
      ? `보관기간이 지난 ${purge.purged}건, 만료된 미제출 링크 ${purge.cleaned}건을 자동 파기했습니다.`
      : undefined;

  return (
    <AdminConsole
      rows={rows}
      modules={selectableModules()}
      defaultDays={linkDefaultDays()}
      viewId={sp.view}
      openNew={sp.new === "1"}
      flash={flash}
      now={now}
      drawer={sp.view ? <Drawer id={sp.view} actor={actor} /> : undefined}
    />
  );
}
