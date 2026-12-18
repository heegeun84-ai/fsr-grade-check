"use client";

import { useActionState, useState } from "react";
import { createAction, type CreateState } from "../actions";

interface Mod {
  id: string;
  title: string;
  description: string;
  locked: boolean;
}

function CopyButton({ text, label }: { text: string; label: string }) {
  const [ok, setOk] = useState(false);
  return (
    <button
      type="button"
      className="btn btn-primary btn-sm"
      onClick={async () => {
        await navigator.clipboard.writeText(text);
        setOk(true);
        setTimeout(() => setOk(false), 1500);
      }}
    >
      {ok ? "복사됨 ✓" : label}
    </button>
  );
}

export default function NewRequestForm({ modules, defaultDays }: { modules: Mod[]; defaultDays: number }) {
  const [state, action, pending] = useActionState<CreateState, FormData>(createAction, {});

  if (state.link && state.message)
    return (
      <main className="grid2">
        <div className="card">
          <h1 className="h2">링크가 만들어졌습니다</h1>
          <p className="muted small">상담 유형: {state.modules?.join(", ")}</p>
          <div className="notice">
            보안을 위해 링크 원문은 저장하지 않습니다. <b>이 화면을 닫으면 다시 볼 수 없으니</b> 지금 복사해 주세요. 잃어버리면 새 요청을 만들면 됩니다.
          </div>
          <p style={{ wordBreak: "break-all" }} className="small">{state.link}</p>
          <CopyButton text={state.link} label="링크만 복사" />
        </div>
        <div className="card">
          <h2 className="h2">카카오톡 안내 문구</h2>
          <textarea className="copybox" readOnly value={state.message} />
          <div style={{ marginTop: 8, display: "flex", gap: 8, flexWrap: "wrap" }}>
            <CopyButton text={state.message} label="안내 문구 전체 복사" />
            <a className="btn btn-ghost btn-sm" href="/admin/new">새 요청 하나 더</a>
          </div>
        </div>
      </main>
    );

  return (
    <main className="card" style={{ maxWidth: 640 }}>
      <h1 className="h2">새 요청 만들기</h1>
      <form action={action}>
        <div className="field">
          <label htmlFor="alias">고객 별칭</label>
          <input id="alias" name="alias" type="text" required maxLength={30} placeholder="예: A고객, 12월 수원 카페" />
          <div className="help">실명·연락처는 넣지 마세요. 목록에서 구분하기 위한 이름입니다.</div>
        </div>
        <div className="field">
          <div className="label">상담 유형</div>
          <div className="choices">
            {modules.map((m) => (
              <label key={m.id} className="choice">
                <input type="checkbox" name="modules" value={m.id} defaultChecked={m.locked} disabled={m.locked} />
                <span>
                  <b>{m.title}</b>
                  {m.locked && <span className="opt">(항상 포함)</span>}
                  <br />
                  <span className="muted small">{m.description}</span>
                </span>
              </label>
            ))}
          </div>
        </div>
        <div className="field">
          <label htmlFor="validDays">링크 유효기간</label>
          <div className="with-unit">
            <input id="validDays" name="validDays" type="number" min={1} max={30} defaultValue={defaultDays} />
            <span>일</span>
          </div>
        </div>
        {state.error && <p className="err">{state.error}</p>}
        <button className="btn btn-primary" type="submit" disabled={pending}>{pending ? "만드는 중…" : "링크 만들기"}</button>
      </form>
    </main>
  );
}
