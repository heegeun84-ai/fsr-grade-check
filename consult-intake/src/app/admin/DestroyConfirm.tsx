"use client";

import { useActionState, useState } from "react";
import { destroyAction } from "./actions";

/** 2단계 파기 확인: [즉시 파기] → 별칭을 직접 입력해야 최종 파기 버튼이 활성화된다. */
export default function DestroyConfirm({ id, alias, retainUntil }: { id: string; alias: string; retainUntil?: string }) {
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [state, action, pending] = useActionState<{ error?: string }, FormData>(destroyAction, {});
  return (
    <>
      <button type="button" className="btn btn-danger btn-sm" onClick={() => setOpen(true)}>즉시 파기</button>
      {open && (
        <>
          <div className="overlay" style={{ zIndex: 48 }} onClick={() => !pending && setOpen(false)} />
          <div className="modal" role="alertdialog" aria-modal="true" style={{ zIndex: 55 }}>
            <h2>정말 파기할까요?</h2>
            <p className="muted" style={{ marginTop: 6 }}>
              <b>{alias}</b>님이 제출한 정보를 지금 영구 삭제합니다. 파기 후에는 <b>복구할 수 없으며</b>, 파기 이력만 남습니다.
              {retainUntil && <> (원래 자동 파기 예정일: {retainUntil.slice(0, 10)})</>}
            </p>
            <form action={action}>
              <input type="hidden" name="id" value={id} />
              <div className="field">
                <label className="field-label" htmlFor="confirmAlias">확인을 위해 별칭 <b>{alias}</b>을(를) 입력해 주세요</label>
                <input id="confirmAlias" name="confirmAlias" className="inp" autoComplete="off" value={typed} onChange={(e) => setTyped(e.target.value)} />
              </div>
              {state.error && <div className="err" role="alert">{state.error}</div>}
              <div className="modal-actions">
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setOpen(false)} disabled={pending}>취소</button>
                <button type="submit" className="btn btn-danger-solid btn-sm" disabled={typed.trim() !== alias || pending}>{pending ? "파기 중…" : "영구 파기"}</button>
              </div>
            </form>
          </div>
        </>
      )}
    </>
  );
}
