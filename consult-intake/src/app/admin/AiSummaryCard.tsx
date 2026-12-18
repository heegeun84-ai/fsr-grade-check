"use client";

import { useActionState, useEffect, useState } from "react";
import { exportAiAction, type ExportState } from "./actions";

interface Props {
  id: string;
  text: string;
  excludedModules: string[];
  exportReady: boolean;
  exportedAt?: string;
}

const dt = (iso: string) => new Intl.DateTimeFormat("ko-KR", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Seoul" }).format(new Date(iso));

export default function AiSummaryCard({ id, text, excludedModules, exportReady, exportedAt }: Props) {
  const [state, action, pending] = useActionState<ExportState, FormData>(exportAiAction, {});
  const [toast, setToast] = useState("");
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(""), 2200);
    return () => clearTimeout(t);
  }, [toast]);
  const last = state.exportedAt ?? exportedAt;

  return (
    <section className="card ai-card">
      <div className="card-head">
        <h3 className="h2">AI용 비식별 요약</h3>
        <span className="badge b-ok">개인 식별정보 제외</span>
      </div>
      <p className="hint" style={{ marginTop: 0 }}>
        성명·연락처·이메일·생년월일·상세주소·매장명·제3자 성함·상담 일정·건강 관련 정보는 넣지 않았어요. 나이는 연령대로, 주소는 시·도로만 바꿨어요.
      </p>
      {excludedModules.length > 0 && <p className="notice">비식별 규칙이 없는 모듈은 제외했어요: {excludedModules.join(", ")}</p>}
      <pre className="ai-text">{text}</pre>
      <div className="btn-row">
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={async () => {
            await navigator.clipboard.writeText(text);
            setToast("비식별 요약을 복사했어요");
          }}
        >
          요약 복사
        </button>
        <form action={action}>
          <input type="hidden" name="id" value={id} />
          <button className="btn btn-primary btn-sm" disabled={!exportReady || pending}>
            {pending ? "내보내는 중…" : last ? "AI 시트에 다시 내보내기" : "AI 시트로 내보내기"}
          </button>
        </form>
      </div>
      {!exportReady && <p className="hint">AI 시트가 아직 설정되지 않았어요(AI_SUMMARY_SPREADSHEET_ID). 복사는 지금도 쓸 수 있어요.</p>}
      {state.error && <p className="err" role="alert">{state.error}</p>}
      {last && <p className="hint">마지막 내보내기 {dt(last)}{state.summaryId ? ` · 요약 ID ${state.summaryId}` : ""} — 원본을 파기하면 AI 시트의 요약도 함께 지워져요.</p>}
      {toast && <div className="toast" role="status">{toast}</div>}
    </section>
  );
}
