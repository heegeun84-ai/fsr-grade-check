import { headers } from "next/headers";
import { buildConsentDoc } from "@/lib/consent";
import { planner, retentionDays } from "@/lib/env";
import { clientIp, rateLimit } from "@/lib/ratelimit";
import { openLink } from "@/lib/service";
import FormWizard from "./FormWizard";

export const dynamic = "force-dynamic";

function Notice({ title, body }: { title: string; body: string }) {
  const p = planner();
  return (
    <main className="wrap">
      <div className="topbar"><span className="planner">{p.display}</span></div>
      <div className="card center" style={{ marginTop: 24, padding: "32px 22px" }}>
        <h1 className="title">{title}</h1>
        <p className="sub" style={{ marginTop: 8 }}>{body}</p>
        {p.phone && <p className="hint">문의: {p.phone}</p>}
      </div>
    </main>
  );
}

export default async function FormPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const h = await headers();
  if (!rateLimit("open:" + clientIp(h), 30, 10 * 60 * 1000))
    return <Notice title="잠시 후 다시 시도해 주세요" body="짧은 시간에 요청이 많아 잠시 접속이 제한되었습니다." />;

  const link = await openLink(token);
  if (link.state === "submitted")
    return <Notice title="이미 제출이 완료된 링크예요" body="소중한 정보 감사합니다. 내용을 고치고 싶으시면 담당 설계사에게 새 링크를 요청해 주세요." />;
  if (link.state === "expired")
    return <Notice title="사용 기간이 지난 링크예요" body="보안을 위해 링크는 정해진 기간에만 사용할 수 있어요. 담당 설계사에게 새 링크를 요청해 주세요." />;
  if (link.state !== "ok")
    return <Notice title="확인할 수 없는 링크예요" body="주소가 정확한지 확인해 주시고, 문제가 계속되면 담당 설계사에게 문의해 주세요." />;

  const p = planner();
  const days = retentionDays();
  const doc = buildConsentDoc(link.modules, days, p.display);
  return (
    <FormWizard
      token={token}
      modules={link.modules}
      consentDoc={{ version: doc.version, blocks: doc.blocks, common: doc.common }}
      planner={{ display: p.display, phone: p.phone, name: p.name }}
      retentionDays={days}
      expiresAt={link.record.expiresAt}
    />
  );
}
