"use client";

import { useEffect, useMemo, useState } from "react";
import type { ConsentBlock } from "@/lib/consent";
import { formatValue } from "@/lib/format";
import type { AnswerValue, ConsentChoice, FieldDef, ModuleDef, SectionDef } from "@/lib/schema-types";
import { answerKey, choiceOptions, processAnswers, visibleFields } from "@/lib/validate";

interface Props {
  token: string;
  modules: ModuleDef[];
  consentDoc: { version: string; blocks: ConsentBlock[]; common: string[] };
  planner: { display: string; phone: string; name: string };
  retentionDays: number;
  expiresAt: string;
}

type Step =
  | { key: "intro" }
  | { key: "consent" }
  | { key: string; m: ModuleDef; s: SectionDef; first: boolean; fields: FieldDef[] }
  | { key: "review" };

type Raw = Record<string, unknown>;

const fmtDate = (iso: string) =>
  new Intl.DateTimeFormat("ko-KR", { month: "long", day: "numeric", weekday: "short", timeZone: "Asia/Seoul" }).format(new Date(iso));

export default function FormWizard({ token, modules, consentDoc, planner, retentionDays, expiresAt }: Props) {
  const [consent, setConsent] = useState<ConsentChoice>({ required: false, optional: false, sensitive: false });
  const [answers, setAnswers] = useState<Raw>({});
  const [stepKey, setStepKey] = useState("intro");
  const [showErrors, setShowErrors] = useState(false);
  const [returnToReview, setReturnToReview] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);
  const [serverMsg, setServerMsg] = useState("");

  const hasKind = (k: keyof ConsentChoice) => consentDoc.blocks.some((b) => b.kind === k);

  const steps: Step[] = useMemo(() => {
    const out: Step[] = [{ key: "intro" }, { key: "consent" }];
    for (const m of modules) {
      let first = true;
      m.sections.forEach((s, i) => {
        const fields = visibleFields(m, s, consent, answers);
        if (fields.length === 0) return;
        out.push({ key: `${m.id}:${i}`, m, s, first, fields });
        first = false;
      });
    }
    out.push({ key: "review" });
    return out;
  }, [modules, consent, answers]);

  const idx = Math.max(0, steps.findIndex((s) => s.key === stepKey));
  const step = steps[idx];
  const result = useMemo(() => processAnswers(modules, consent, answers), [modules, consent, answers]);

  const dirty = Object.keys(answers).length > 0 && !done;
  useEffect(() => {
    if (!dirty) return;
    const h = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [dirty]);

  const go = (key: string) => {
    setStepKey(key);
    setShowErrors(false);
    window.scrollTo({ top: 0 });
  };

  const sectionErrors = (st: Step): string[] =>
    "fields" in st ? st.fields.map((f) => answerKey(st.m.id, f.id)).filter((k) => result.errors[k]) : [];

  const next = () => {
    if (step.key === "consent" && !consent.required) {
      setShowErrors(true);
      return;
    }
    if (sectionErrors(step).length) {
      setShowErrors(true);
      setTimeout(() => document.querySelector(".err")?.scrollIntoView({ block: "center", behavior: "smooth" }), 0);
      return;
    }
    if (returnToReview && "fields" in step) {
      setReturnToReview(false);
      go("review");
      return;
    }
    go(steps[Math.min(idx + 1, steps.length - 1)].key);
  };
  const prev = () => go(steps[Math.max(0, idx - 1)].key);

  const set = (key: string, v: unknown) => setAnswers((a) => ({ ...a, [key]: v }));

  const submit = async () => {
    const firstBad = steps.find((s) => sectionErrors(s).length > 0);
    if (firstBad) {
      go(firstBad.key);
      setShowErrors(true);
      return;
    }
    setSubmitting(true);
    setServerMsg("");
    try {
      const res = await fetch("/api/submit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, consent, answers: result.values }),
      });
      const data = (await res.json()) as { ok: boolean; code?: string };
      if (data.ok) {
        setDone(true);
        setAnswers({});
        window.scrollTo({ top: 0 });
      } else if (data.code === "submitted") setServerMsg("이미 제출된 링크입니다. 담당 설계사에게 새 링크를 요청해 주세요.");
      else if (data.code === "expired") setServerMsg("링크 사용 기간이 지났습니다. 담당 설계사에게 새 링크를 요청해 주세요.");
      else if (data.code === "validation") setServerMsg("입력 내용을 다시 확인해 주세요.");
      else if (data.code === "rate") setServerMsg("요청이 많아 잠시 제한되었습니다. 잠시 후 다시 시도해 주세요.");
      else setServerMsg("제출 중 문제가 생겼어요. 잠시 후 다시 시도해 주세요.");
    } catch {
      setServerMsg("네트워크 연결을 확인한 뒤 다시 시도해 주세요.");
    } finally {
      setSubmitting(false);
    }
  };

  if (done)
    return (
      <main className="wrap">
        <div className="card center" style={{ marginTop: 40 }}>
          <div className="planner">{planner.display}</div>
          <h1 className="h1">제출이 완료되었어요</h1>
          <p>바쁘신 중에 시간 내 주셔서 감사합니다.<br />보내주신 내용을 꼼꼼히 확인하고 상담 때 찾아뵙겠습니다.</p>
          <p className="muted small">입력하신 정보는 제출일로부터 {retentionDays}일 후 자동으로 파기됩니다. 이 창은 닫으셔도 됩니다.</p>
        </div>
      </main>
    );

  const sectionSteps = steps.filter((s) => "fields" in s);
  const pos = "fields" in step ? sectionSteps.indexOf(step) + 1 : 0;
  const pct = step.key === "intro" ? 0 : step.key === "consent" ? 8 : step.key === "review" ? 100 : 10 + Math.round((pos / (sectionSteps.length + 1)) * 85);

  return (
    <main className="wrap">
      <div className="planner">{planner.display}</div>
      <div className="progress" aria-hidden><div style={{ width: `${pct}%` }} /></div>

      {step.key === "intro" && (
        <div className="card">
          <h1 className="h1">상담 준비를 위한 정보 입력</h1>
          <p>
            안녕하세요. <b>{planner.display}</b>입니다.
            <br />더 정확하고 알찬 상담을 준비하기 위해 몇 가지 정보를 여쭙고자 합니다.
          </p>
          <ul className="info-list">
            <li><b>누가 받나요?</b> {planner.display} 본인만 확인합니다.</li>
            <li><b>왜 받나요?</b> 상담 준비와 보장 설계에만 사용합니다.</li>
            <li><b>무엇을 받나요?</b> {modules.map((m) => m.title).join(", ")}</li>
            <li><b>언제까지 보관하나요?</b> 제출일로부터 {retentionDays}일 후 자동 파기됩니다.</li>
            <li><b>거부할 수 있나요?</b> 네, 언제든 거부하실 수 있으며 전화 상담도 가능합니다.</li>
          </ul>
          <div className="notice">주민등록번호, 계좌·카드번호, 증권번호, 병력은 받지 않습니다. 소요 시간은 3~5분 정도예요.</div>
          <p className="muted small">
            이 링크는 {fmtDate(expiresAt)}까지, 한 번만 제출할 수 있어요.
            {planner.phone && <> 문의: {planner.phone}</>}
          </p>
        </div>
      )}

      {step.key === "consent" && (
        <div className="card">
          <h1 className="h1">개인정보 수집·이용 동의</h1>
          <p className="muted small">동의 문구 버전 {consentDoc.version}</p>
          {consentDoc.blocks.length > 1 && (
            <label className="agree">
              <input
                type="checkbox"
                checked={consentDoc.blocks.every((b) => consent[b.kind])}
                onChange={(e) => setConsent({ required: e.target.checked, optional: hasKind("optional") && e.target.checked, sensitive: hasKind("sensitive") && e.target.checked })}
              />
              아래 내용에 모두 동의합니다
            </label>
          )}
          {consentDoc.blocks.map((b) => (
            <div className="consent-block" key={b.kind}>
              <h3>{b.title}</h3>
              <table className="consent-table">
                <tbody>
                  <tr><th>목적</th><td>{b.purpose}</td></tr>
                  <tr><th>항목</th><td>{b.items.join(", ")}</td></tr>
                  <tr><th>보유기간</th><td>{b.retention}</td></tr>
                  <tr><th>거부 권리</th><td>{b.refusal}</td></tr>
                </tbody>
              </table>
              {b.note && <p className="muted small">{b.note}</p>}
              <label className="agree">
                <input type="checkbox" checked={consent[b.kind]} onChange={(e) => setConsent((c) => ({ ...c, [b.kind]: e.target.checked }))} />
                {b.kind === "required" ? "동의합니다 (필수)" : "동의합니다 (선택)"}
              </label>
            </div>
          ))}
          <ul className="info-list muted small">
            {consentDoc.common.map((c) => <li key={c}>{c}</li>)}
          </ul>
          {showErrors && !consent.required && <p className="err">필수 항목에 동의하셔야 다음으로 진행할 수 있어요.</p>}
        </div>
      )}

      {"fields" in step && (
        <div className="card">
          <p className="step-label">{step.m.title} · {pos}/{sectionSteps.length}</p>
          <h1 className="h1">{step.s.title}</h1>
          {step.s.description && <p className="muted">{step.s.description}</p>}
          {step.first && step.m.notice && <div className="notice">{step.m.notice}</div>}
          {step.s.notice && <div className="notice">{step.s.notice}</div>}
          {step.first && step.m.sensitiveHint && !consent.sensitive && <div className="notice">{step.m.sensitiveHint}</div>}
          {step.fields.map((f) => {
            const k = answerKey(step.m.id, f.id);
            return <Field key={k} id={k} field={f} value={answers[k]} onChange={(v) => set(k, v)} error={showErrors ? result.errors[k] : undefined} />;
          })}
        </div>
      )}

      {step.key === "review" && (
        <div className="card review">
          <h1 className="h1">입력 내용 확인</h1>
          <p className="muted">제출 전에 한 번 더 확인해 주세요. 제출 후에는 수정할 수 없어요.</p>
          {sectionSteps.map((st) =>
            "fields" in st ? (
              <div key={st.key} style={{ borderTop: "1px solid var(--line)", marginTop: 14, paddingTop: 10 }}>
                <div className="review-sec">
                  <b>{st.s.title}</b>
                  <button className="btn-link" onClick={() => { setReturnToReview(true); go(st.key); }}>수정</button>
                </div>
                <dl>
                  {st.fields.map((f) => {
                    const v = result.values[answerKey(st.m.id, f.id)] as AnswerValue | undefined;
                    return (
                      <div key={f.id}>
                        <dt>{f.label}</dt>
                        <dd>{v === undefined ? <span className="muted">입력 안 함</span> : formatValue(f, v)}</dd>
                      </div>
                    );
                  })}
                </dl>
              </div>
            ) : null,
          )}
          {serverMsg && <p className="err">{serverMsg}</p>}
        </div>
      )}

      <div className="nav-bar">
        <div className={`inner ${idx === 0 ? "single" : ""}`}>
          {idx > 0 && <button className="btn btn-ghost" onClick={prev} disabled={submitting}>이전</button>}
          {step.key === "review" ? (
            <button className="btn btn-primary" onClick={submit} disabled={submitting}>{submitting ? "제출 중…" : "제출하기"}</button>
          ) : (
            <button className="btn btn-primary" onClick={next}>{step.key === "intro" ? "시작하기" : returnToReview && "fields" in step ? "확인 화면으로" : "다음"}</button>
          )}
        </div>
      </div>
    </main>
  );
}

function Field({ id, field: f, value, onChange, error }: { id: string; field: FieldDef; value: unknown; onChange: (v: unknown) => void; error?: string }) {
  const label = (
    <>
      {f.label}
      {f.required && !f.sensitive ? <span className="req">*</span> : <span className="opt">(선택)</span>}
    </>
  );
  const str = typeof value === "string" ? value : "";
  let input: React.ReactNode;

  switch (f.type) {
    case "textarea":
      input = <textarea id={id} value={str} maxLength={f.maxLength ?? 1000} placeholder={f.placeholder} onChange={(e) => onChange(e.target.value)} />;
      break;
    case "radio":
    case "yesno": {
      const opts = choiceOptions(f);
      input = (
        <div className={`choices ${opts.length <= 3 ? "inline" : ""}`} role="radiogroup">
          {opts.map((o) => (
            <label key={o} className={`choice ${str === o ? "on" : ""}`}>
              <input type="radio" name={id} checked={str === o} onChange={() => onChange(o)} />
              {o}
            </label>
          ))}
        </div>
      );
      break;
    }
    case "checkbox": {
      const arr = Array.isArray(value) ? (value as string[]) : [];
      input = (
        <div className="choices">
          {choiceOptions(f).map((o) => (
            <label key={o} className={`choice ${arr.includes(o) ? "on" : ""}`}>
              <input type="checkbox" checked={arr.includes(o)} onChange={(e) => onChange(e.target.checked ? [...arr, o] : arr.filter((x) => x !== o))} />
              {o}
            </label>
          ))}
        </div>
      );
      break;
    }
    case "select":
      input = (
        <select id={id} value={str} onChange={(e) => onChange(e.target.value)}>
          <option value="">선택해 주세요</option>
          {choiceOptions(f).map((o) => <option key={o} value={o}>{o}</option>)}
        </select>
      );
      break;
    case "repeat":
      input = <Repeat field={f} value={Array.isArray(value) ? (value as Record<string, string>[]) : []} onChange={onChange} />;
      break;
    default: {
      const type = f.type === "tel" ? "tel" : f.type === "email" ? "email" : f.type === "date" ? "date" : f.type === "month" ? "month" : "text";
      const inputMode = f.type === "number" ? "decimal" : f.type === "tel" ? "tel" : f.type === "email" ? "email" : undefined;
      const el = (
        <input
          id={id}
          type={type}
          inputMode={inputMode}
          value={str}
          placeholder={f.placeholder ?? (f.type === "month" ? "YYYY-MM" : undefined)}
          maxLength={f.maxLength ?? 200}
          autoComplete={f.type === "tel" ? "tel" : f.type === "email" ? "email" : f.id === "name" ? "name" : "off"}
          onChange={(e) => onChange(e.target.value)}
        />
      );
      input = f.unit ? <div className="with-unit">{el}<span>{f.unit}</span></div> : el;
    }
  }

  const isGroup = f.type === "radio" || f.type === "yesno" || f.type === "checkbox" || f.type === "repeat";
  return (
    <div className="field">
      {isGroup ? <div className="label">{label}</div> : <label htmlFor={id}>{label}</label>}
      {input}
      {f.help && <div className="help">{f.help}</div>}
      {error && <div className="err">{error}</div>}
    </div>
  );
}

function Repeat({ field, value, onChange }: { field: FieldDef; value: Record<string, string>[]; onChange: (v: unknown) => void }) {
  const subs = field.fields ?? [];
  const max = field.maxItems ?? 10;
  const update = (i: number, k: string, v: string) => onChange(value.map((it, j) => (j === i ? { ...it, [k]: v } : it)));
  return (
    <div>
      {value.map((it, i) => (
        <div className="repeat-item" key={i}>
          <div className={`repeat-row ${subs.length >= 3 ? "three" : ""}`}>
            {subs.map((s) =>
              s.type === "select" ? (
                <select key={s.id} aria-label={s.label} value={it[s.id] ?? ""} onChange={(e) => update(i, s.id, e.target.value)}>
                  <option value="">{s.label}</option>
                  {(s.options ?? []).map((o) => <option key={o} value={o}>{o}</option>)}
                </select>
              ) : (
                <input
                  key={s.id}
                  aria-label={s.label}
                  type="text"
                  inputMode={s.type === "number" ? "decimal" : undefined}
                  placeholder={s.placeholder ? `${s.label} (${s.placeholder})` : s.label}
                  value={it[s.id] ?? ""}
                  onChange={(e) => update(i, s.id, e.target.value)}
                />
              ),
            )}
          </div>
          <button type="button" className="btn-link" onClick={() => onChange(value.filter((_, j) => j !== i))}>삭제</button>
        </div>
      ))}
      {value.length < max && (
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => onChange([...value, {}])}>+ 추가</button>
      )}
    </div>
  );
}
