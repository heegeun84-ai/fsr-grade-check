"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useMemo, useState } from "react";
import { createAction, reissueAction, type LinkState } from "./actions";

export interface Row {
  id: string;
  alias: string;
  status: "pending" | "submitted" | "expired";
  modules: string;
  createdAt: string;
  expiresAt: string;
  submittedAt?: string;
  retainUntil?: string;
}
interface Mod {
  id: string;
  title: string;
  description: string;
  locked: boolean;
}

type Tab = "all" | "pending" | "submitted" | "expired";
const TABS: { id: Tab; label: string }[] = [
  { id: "all", label: "전체" },
  { id: "pending", label: "입력 대기" },
  { id: "submitted", label: "제출 완료" },
  { id: "expired", label: "만료" },
];
const DAYS = [1, 3, 7, 14];

const ymd = (iso?: string) =>
  iso ? new Intl.DateTimeFormat("ko-KR", { year: "2-digit", month: "2-digit", day: "2-digit", timeZone: "Asia/Seoul" }).format(new Date(iso)) : "-";
const dday = (iso: string, now: number) => {
  const d = Math.ceil((Date.parse(iso) - now) / 86400000);
  return d > 0 ? `D-${d}` : d === 0 ? "D-day" : "지남";
};

export default function AdminConsole(props: {
  rows: Row[];
  modules: Mod[];
  defaultDays: number;
  viewId?: string;
  openNew?: boolean;
  flash?: string;
  now: number;
  drawer?: React.ReactNode;
}) {
  const { rows, modules, defaultDays, viewId, flash, now, drawer } = props;
  const router = useRouter();
  const [tab, setTab] = useState<Tab>("all");
  const [q, setQ] = useState("");
  const [newOpen, setNewOpen] = useState(!!props.openNew);
  const [reissue, setReissue] = useState<Row | null>(null);
  const [toast, setToast] = useState("");

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(""), 1800);
    return () => clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (newOpen || reissue) return;
      if (viewId) router.push("/admin");
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [viewId, newOpen, reissue, router]);

  const counts = useMemo(() => {
    const c: Record<Tab, number> = { all: rows.length, pending: 0, submitted: 0, expired: 0 };
    for (const r of rows) c[r.status]++;
    return c;
  }, [rows]);
  const shown = rows.filter((r) => (tab === "all" || r.status === tab) && (!q || r.alias.toLowerCase().includes(q.trim().toLowerCase())));

  return (
    <main>
      <div className="page-head">
        <h1>상담 정보 요청 관리</h1>
        <button className="btn btn-primary btn-sm" onClick={() => setNewOpen(true)}>+ 새 1회용 링크 생성</button>
      </div>
      {flash && <div className="flash">{flash}</div>}

      <div className="toolbar">
        <div className="tabs" role="tablist">
          {TABS.map((t) => (
            <button key={t.id} role="tab" aria-selected={tab === t.id} className={tab === t.id ? "on" : ""} onClick={() => setTab(t.id)}>
              {t.label}<span className="cnt">{counts[t.id]}</span>
            </button>
          ))}
        </div>
        <input className="search" type="search" placeholder="별칭으로 검색" value={q} onChange={(e) => setQ(e.target.value)} aria-label="별칭 검색" />
      </div>

      <div className="table-card">
        <table className="list">
          <thead>
            <tr>
              <th>별칭</th>
              <th>상태</th>
              <th>상담 유형</th>
              <th>생성일</th>
              <th>링크 만료 / 자동 파기 예정</th>
              <th style={{ textAlign: "right" }}>작업</th>
            </tr>
          </thead>
          <tbody>
            {shown.length === 0 && (
              <tr><td colSpan={6} className="empty">{rows.length ? "조건에 맞는 요청이 없습니다." : "아직 요청이 없습니다. 오른쪽 위 버튼으로 첫 링크를 만들어 보세요."}</td></tr>
            )}
            {shown.map((r) => (
              <tr key={r.id} className={viewId === r.id ? "sel" : ""}>
                <td><b>{r.alias}</b></td>
                <td>
                  <span className={`badge ${r.status === "submitted" ? "b-submitted" : r.status === "expired" ? "b-expired" : "b-pending"}`}>
                    {r.status === "submitted" ? "제출 완료" : r.status === "expired" ? "만료됨" : "입력 대기"}
                  </span>
                </td>
                <td className="small muted">{r.modules}</td>
                <td className="small">{ymd(r.createdAt)}</td>
                <td className="small">
                  {r.status === "submitted" ? (
                    <>파기 {ymd(r.retainUntil)} <span className="dday">{r.retainUntil && dday(r.retainUntil, now)}</span></>
                  ) : (
                    <>만료 {ymd(r.expiresAt)} <span className={`dday ${r.status === "pending" && Date.parse(r.expiresAt) - now < 86400000 ? "soon" : ""}`}>{dday(r.expiresAt, now)}</span></>
                  )}
                </td>
                <td style={{ textAlign: "right" }}>
                  {r.status === "submitted" ? (
                    <Link className="btn btn-primary btn-xs" href={`/admin?view=${r.id}`} scroll={false}>내용 열람</Link>
                  ) : (
                    <button className="btn btn-secondary btn-xs" onClick={() => setReissue(r)}>링크 재발급</button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="hint">링크 원문은 보안을 위해 저장하지 않아요. 링크를 잃어버렸다면 [링크 재발급]으로 새로 만들 수 있고, 이전 링크는 바로 사용할 수 없게 됩니다.</p>

      {newOpen && (
        <LinkModal title="새 1회용 링크 생성" onClose={() => setNewOpen(false)} onCopied={setToast} action={createAction} defaultDays={defaultDays}>
          <div className="field">
            <label className="field-label" htmlFor="alias">고객 별칭</label>
            <input id="alias" name="alias" className="inp" required maxLength={30} placeholder="예: A고객, 12월 수원 카페" />
            <div className="hint">실명·연락처는 넣지 마세요. 목록에서 구분하기 위한 이름이에요.</div>
          </div>
          <fieldset className="field">
            <legend className="field-label">상담 유형</legend>
            <ModulePicker modules={modules} />
          </fieldset>
        </LinkModal>
      )}

      {reissue && (
        <LinkModal title={`링크 재발급 · ${reissue.alias}`} onClose={() => setReissue(null)} onCopied={setToast} action={reissueAction} defaultDays={defaultDays}>
          <input type="hidden" name="id" value={reissue.id} />
          <div className="notice" style={{ marginTop: 14 }}>새 링크를 만들면 <b>이전에 보낸 링크는 바로 사용할 수 없게</b> 됩니다.</div>
        </LinkModal>
      )}

      {drawer && (
        <>
          <Link href="/admin" className="overlay" aria-label="닫기" scroll={false} />
          <aside className="drawer" role="dialog" aria-modal="true">{drawer}</aside>
        </>
      )}

      {toast && <div className="toast" role="status">{toast}</div>}
    </main>
  );
}

function ModulePicker({ modules }: { modules: Mod[] }) {
  const [sel, setSel] = useState<string[]>([]);
  return (
    <div className="choices">
      {modules.map((m) => {
        const on = m.locked || sel.includes(m.id);
        return (
          <label key={m.id} className={`chip ${on ? "on" : ""}`} style={m.locked ? { cursor: "default" } : undefined}>
            <input
              type="checkbox"
              name="modules"
              value={m.id}
              checked={on}
              disabled={m.locked}
              onChange={(e) => setSel((s) => (e.target.checked ? [...s, m.id] : s.filter((x) => x !== m.id)))}
            />
            <span className="box"><svg className="check" width="13" height="13" viewBox="0 0 16 16" fill="none"><path d="M3 8.5l3.2 3L13 4.5" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" /></svg></span>
            <span>
              {m.title}
              {m.locked && <span className="opt">(항상 포함)</span>}
              <br />
              <span className="hint" style={{ fontWeight: 400 }}>{m.description}</span>
            </span>
          </label>
        );
      })}
    </div>
  );
}

function LinkModal({
  title,
  onClose,
  onCopied,
  action,
  defaultDays,
  children,
}: {
  title: string;
  onClose: () => void;
  onCopied: (m: string) => void;
  action: (prev: LinkState, form: FormData) => Promise<LinkState>;
  defaultDays: number;
  children: React.ReactNode;
}) {
  const [state, formAction, pending] = useActionState<LinkState, FormData>(action, {});
  const [days, setDays] = useState(DAYS.includes(defaultDays) ? defaultDays : 7);
  const router = useRouter();

  useEffect(() => {
    const h = (e: KeyboardEvent) => e.key === "Escape" && !state.link && onClose();
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [onClose, state.link]);

  const copy = async (text: string, msg: string) => {
    await navigator.clipboard.writeText(text);
    onCopied(msg);
  };
  const close = () => {
    onClose();
    if (state.link) router.refresh();
  };

  return (
    <>
      <div className="overlay" onClick={state.link ? undefined : onClose} />
      <div className="modal" role="dialog" aria-modal="true" aria-label={title}>
        <h2>{title}</h2>
        {state.link && state.message ? (
          <div>
            <p className="hint" style={{ marginTop: 0 }}>{state.alias} · {state.modules?.join(", ")}</p>
            <div className="notice">보안을 위해 링크 원문은 저장하지 않아요. <b>이 창을 닫으면 다시 볼 수 없으니</b> 지금 복사해 주세요.</div>
            <div className="sec-title">링크</div>
            <div className="linkbox">{state.link}</div>
            <div style={{ marginTop: 8 }}>
              <button className="btn btn-secondary btn-sm" onClick={() => copy(state.link!, "링크가 복사되었습니다")}>링크만 복사</button>
            </div>
            <div className="sec-title">카카오톡 안내 문구</div>
            <textarea className="copybox" readOnly value={state.message} />
            <div className="modal-actions">
              <button className="btn btn-secondary btn-sm" onClick={close}>닫기</button>
              <button className="btn btn-primary btn-sm" onClick={() => copy(state.message!, "안내 문구가 복사되었습니다")}>안내 문구 전체 복사</button>
            </div>
          </div>
        ) : (
          <form action={formAction}>
            {children}
            <fieldset className="field">
              <legend className="field-label">링크 유효기간</legend>
              <div className="choices split" style={{ "--cols": DAYS.length } as React.CSSProperties}>
                {DAYS.map((d) => (
                  <label key={d} className={`chip ${days === d ? "on" : ""}`}>
                    <input type="radio" name="validDays" value={d} checked={days === d} onChange={() => setDays(d)} />
                    <span>{d}일{d === 7 ? " (기본)" : ""}</span>
                  </label>
                ))}
              </div>
            </fieldset>
            {state.error && <div className="err" role="alert">{state.error}</div>}
            <div className="modal-actions">
              <button type="button" className="btn btn-secondary btn-sm" onClick={onClose}>취소</button>
              <button type="submit" className="btn btn-primary btn-sm" disabled={pending}>{pending ? "만드는 중…" : "링크 만들기"}</button>
            </div>
          </form>
        )}
      </div>
    </>
  );
}
