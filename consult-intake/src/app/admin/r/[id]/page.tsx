import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { formatValue } from "@/lib/format";
import { viewRequest } from "@/lib/service";
import { destroyAction } from "../../actions";
import DestroyButton from "./DestroyButton";

export const dynamic = "force-dynamic";

const d = (iso?: string) =>
  iso ? new Intl.DateTimeFormat("ko-KR", { dateStyle: "medium", timeStyle: "medium", timeZone: "Asia/Seoul" }).format(new Date(iso)) : "-";

export default async function RequestDetail({ params }: { params: Promise<{ id: string }> }) {
  const actor = await requireAdmin();
  const { id } = await params;
  const res = await viewRequest(id, actor);
  if (!res) notFound();
  const { record: r, view } = res;
  const c = r.consent;

  return (
    <main>
      <div className="card">
        <h1 className="h2">{r.alias}</h1>
        <dl className="kv">
          <dt>제출 일시</dt><dd>{d(r.submittedAt)}</dd>
          <dt>자동 파기 예정</dt><dd>{d(r.retainUntil)}</dd>
          <dt>동의 문구 버전</dt><dd>{c ? `${c.version} (해시 ${c.textHash.slice(0, 12)}…)` : "-"}</dd>
          <dt>동의 일시</dt><dd>{d(c?.agreedAt)}</dd>
          <dt>동의 내역</dt>
          <dd>
            필수 {c?.required ? "동의" : "-"} · 선택 {c?.optional ? "동의" : "미동의"} · 민감정보 {c?.sensitive ? "동의" : "미동의"}
          </dd>
        </dl>
      </div>

      {r.status !== "submitted" && <div className="card muted">아직 제출되지 않은 요청입니다.</div>}

      {view.map((m) => (
        <div className="card" key={m.id}>
          <h2 className="h2">{m.title}</h2>
          {m.sections.map((s) => (
            <div key={s.title} style={{ marginTop: 12 }}>
              <div className="muted small" style={{ fontWeight: 700 }}>{s.title}</div>
              <dl className="kv">
                {s.rows.map((row) => (
                  <div key={row.label} style={{ display: "contents" }}>
                    <dt>
                      {row.label} {row.sensitive && <span className="badge b-sens">민감</span>}
                    </dt>
                    <dd>{formatValue(row.field, row.value)}</dd>
                  </div>
                ))}
              </dl>
            </div>
          ))}
        </div>
      ))}

      <div className="card">
        <h2 className="h2">파기</h2>
        <p className="muted small">상담이 끝났거나 고객이 삭제를 요청한 경우 즉시 파기합니다. 되돌릴 수 없으며 파기 이력이 남습니다.</p>
        <form action={destroyAction}>
          <input type="hidden" name="id" value={r.id} />
          <DestroyButton />
        </form>
      </div>
    </main>
  );
}
