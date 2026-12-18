// 상담 유형 미리보기: 링크를 만들지 않고 고객이 보게 될 화면을 그대로 확인한다.
// 아무것도 저장·전송하지 않으며 접근 기록도 남기지 않는다(개인정보를 다루지 않음).
import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { buildConsentDoc } from "@/lib/consent";
import { planner, linkDefaultDays, retentionDays } from "@/lib/env";
import { loadModules, resolveModules } from "@/lib/modules";
import FormWizard from "../../f/[token]/FormWizard";

export const dynamic = "force-dynamic";

export default async function PreviewPage({ searchParams }: { searchParams: Promise<{ m?: string | string[]; go?: string }> }) {
  await requireAdmin();
  const sp = await searchParams;
  const chosen = sp.m === undefined ? [] : Array.isArray(sp.m) ? sp.m : [sp.m];
  const all = loadModules();

  if (!sp.go) {
    return (
      <main>
        <div className="page-head">
          <div>
            <h1 className="title">상담 유형 미리보기</h1>
            <p className="sub">링크를 만들지 않고 고객 화면을 확인해요. 입력해도 저장·전송되지 않아요.</p>
          </div>
        </div>
        <form className="card" method="get">
          <input type="hidden" name="go" value="1" />
          <fieldset className="field" style={{ border: 0, padding: 0, margin: 0 }}>
            <legend className="field-label">포함할 상담 유형</legend>
            <div className="choices">
              {all.map((m) => (
                <label key={m.id} className="chip chip-css">
                  <input type="checkbox" name="m" value={m.id} defaultChecked={m.locked || chosen.includes(m.id)} disabled={m.locked} />
                  <span className="box" aria-hidden="true">✓</span>
                  <span>{m.title}{m.locked ? " (항상 포함)" : ""}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <div className="btn-row" style={{ marginTop: 16 }}>
            <button className="btn btn-primary">고객 화면 보기</button>
            <Link className="btn btn-secondary" href="/admin">돌아가기</Link>
          </div>
          <p className="hint">질문을 고치거나 새 상담 유형을 추가하려면 modules 폴더의 YAML 파일을 수정해 다시 배포해야 해요(README &lsquo;모듈 추가&rsquo; 참고).</p>
        </form>
      </main>
    );
  }

  const mods = resolveModules(chosen);
  const p = planner();
  const days = retentionDays();
  const doc = buildConsentDoc(mods, days, p.display);
  const back = `/admin/preview?${chosen.map((m) => `m=${encodeURIComponent(m)}`).join("&")}`;
  return (
    <div className="preview-frame">
      <div className="preview-bar">
        <span>미리보기 · {mods.map((m) => m.title).join(", ")} · 저장되지 않음</span>
        <Link href={back}>유형 다시 고르기</Link>
      </div>
      <FormWizard
        key={mods.map((m) => m.id).join(",")}
        token="preview"
        preview
        modules={mods}
        consentDoc={{ version: doc.version, blocks: doc.blocks, common: doc.common }}
        planner={{ display: p.display, phone: p.phone, name: p.name }}
        retentionDays={days}
        expiresAt={new Date(Date.now() + linkDefaultDays() * 86400000).toISOString()}
      />
    </div>
  );
}
