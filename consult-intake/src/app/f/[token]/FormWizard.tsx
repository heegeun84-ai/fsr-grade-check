"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { ConsentBlock } from "@/lib/consent";
import { formatValue } from "@/lib/format";
import type { AnswerValue, ConsentChoice, FieldDef, ModuleDef, SectionDef } from "@/lib/schema-types";
import { answerKey, processAnswers, visibleFields } from "@/lib/validate";
import { Field } from "./fields";
import { CheckIcon, DoneIcon, LockIcon } from "./icons";

interface Props {
  token: string;
  modules: ModuleDef[];
  consentDoc: { version: string; blocks: ConsentBlock[]; common: string[] };
  planner: { display: string; phone: string; name: string };
  retentionDays: number;
  expiresAt: string;
  /** 관리자 미리보기: 서버로 아무것도 보내지 않는다 */
  preview?: boolean;
}

type SectionStep = { key: string; m: ModuleDef; s: SectionDef; first: boolean; fields: FieldDef[]; moduleNo: number };
type Step = { key: "intro" } | { key: "consent" } | SectionStep | { key: "review" };
type Raw = Record<string, unknown>;

const isSection = (s: Step): s is SectionStep => "fields" in s;
const fmtDate = (iso: string) =>
  new Intl.DateTimeFormat("ko-KR", { month: "long", day: "numeric", weekday: "short", timeZone: "Asia/Seoul" }).format(new Date(iso));

export default function FormWizard({ token, modules, consentDoc, planner, retentionDays, expiresAt, preview = false }: Props) {
  const [consent, setConsent] = useState<ConsentChoice>({ required: false, optional: false, sensitive: false });
  const [answers, setAnswers] = useState<Raw>({});
  const [stepKey, setStepKey] = useState("intro");
  const [showErrors, setShowErrors] = useState(false);
  const [returnToReview, setReturnToReview] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);
  const [serverMsg, setServerMsg] = useState("");
  const [draftOpen, setDraftOpen] = useState<Record<string, boolean>>({});
  const [draftWarn, setDraftWarn] = useState(false);

  const has = (k: keyof ConsentChoice) => consentDoc.blocks.some((b) => b.kind === k);

  // 단계 목록: 동의·입력값에 따라 조건부 섹션이 추가/제외된다.
  const steps: Step[] = useMemo(() => {
    const out: Step[] = [{ key: "intro" }, { key: "consent" }];
    let moduleNo = 0;
    for (const m of modules) {
      let first = true;
      m.sections.forEach((s, i) => {
        const fields = visibleFields(m, s, consent, answers);
        if (fields.length === 0) return;
        if (first) moduleNo++;
        out.push({ key: `${m.id}:${i}`, m, s, first, fields, moduleNo });
        first = false;
      });
    }
    out.push({ key: "review" });
    return out;
  }, [modules, consent, answers]);

  const sectionSteps = steps.filter(isSection);
  const moduleCount = sectionSteps.reduce((n, s) => Math.max(n, s.moduleNo), 0);
  const idx = Math.max(0, steps.findIndex((s) => s.key === stepKey));
  const step = steps[idx];
  const result = useMemo(() => processAnswers(modules, consent, answers), [modules, consent, answers]);

  // 입력 도중 창을 닫으려 하면 확인(입력값은 브라우저에 저장하지 않으므로 닫으면 사라짐)
  const dirty = Object.keys(answers).length > 0 && !done && !preview;
  useEffect(() => {
    if (!dirty) return;
    const h = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [dirty]);

  const onDraft = useCallback((key: string, open: boolean) => {
    setDraftOpen((d) => (d[key] === open ? d : { ...d, [key]: open }));
    if (!open) setDraftWarn(false);
  }, []);

  const go = (key: string) => {
    setStepKey(key);
    setShowErrors(false);
    setDraftWarn(false);
    window.scrollTo({ top: 0 });
  };

  const errorKeys = (st: Step) => (isSection(st) ? st.fields.map((f) => answerKey(st.m.id, f.id)).filter((k) => result.errors[k]) : []);

  const next = () => {
    if (step.key === "consent" && !consent.required) {
      setShowErrors(true);
      return;
    }
    if (isSection(step) && step.fields.some((f) => draftOpen[answerKey(step.m.id, f.id)])) {
      setDraftWarn(true);
      document.querySelector("[data-editor]")?.scrollIntoView({ block: "center", behavior: "smooth" });
      return;
    }
    const bad = errorKeys(step);
    if (bad.length) {
      setShowErrors(true);
      // 입력값은 그대로 두고 첫 오류 필드로 이동
      setTimeout(() => {
        const el = document.querySelector(`[data-field="${bad[0]}"]`);
        el?.scrollIntoView({ block: "center", behavior: "smooth" });
        (el?.querySelector("input:not([type=radio]):not([type=checkbox]), select, textarea") as HTMLElement | null)?.focus({ preventScroll: true });
      }, 0);
      return;
    }
    if (returnToReview && isSection(step)) {
      setReturnToReview(false);
      go("review");
      return;
    }
    go(steps[Math.min(idx + 1, steps.length - 1)].key);
  };
  const prev = () => {
    if (returnToReview && isSection(step)) {
      setReturnToReview(false);
      go("review");
      return;
    }
    go(steps[Math.max(0, idx - 1)].key);
  };

  const set = (key: string, v: unknown) => setAnswers((a) => ({ ...a, [key]: v }));

  const submit = async () => {
    const firstBad = steps.find((s) => errorKeys(s).length > 0);
    if (firstBad) {
      go(firstBad.key);
      setShowErrors(true);
      return;
    }
    if (preview) {
      setDone(true);
      setAnswers({});
      window.scrollTo({ top: 0 });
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
        return;
      }
      setServerMsg(
        data.code === "submitted"
          ? "이미 제출된 링크예요. 담당 설계사에게 새 링크를 요청해 주세요."
          : data.code === "expired"
            ? "링크 사용 기간이 지났어요. 담당 설계사에게 새 링크를 요청해 주세요."
            : data.code === "validation"
              ? "입력 내용을 다시 확인해 주세요."
              : data.code === "rate"
                ? "요청이 많아 잠시 제한되었어요. 잠시 후 다시 시도해 주세요."
                : "제출 중 문제가 생겼어요. 입력하신 내용은 그대로 있으니 잠시 후 다시 눌러 주세요.",
      );
    } catch {
      setServerMsg("인터넷 연결을 확인한 뒤 다시 눌러 주세요. 입력하신 내용은 그대로 있어요.");
    } finally {
      setSubmitting(false);
    }
  };

  // 섹션 안에서 조건부 하위 질문을 부모 질문 바로 아래에 붙인다.
  const renderFields = (st: SectionStep) => {
    const ids = new Set(st.fields.map((f) => f.id));
    const children: Record<string, FieldDef[]> = {};
    const top: FieldDef[] = [];
    for (const f of st.fields) {
      if (f.showIf && ids.has(f.showIf.field)) (children[f.showIf.field] ??= []).push(f);
      else top.push(f);
    }
    const render = (f: FieldDef): React.ReactNode => {
      const k = answerKey(st.m.id, f.id);
      const kids = children[f.id];
      return (
        <Field
          key={k}
          id={k}
          field={f}
          value={answers[k]}
          onChange={(v) => set(k, v)}
          error={showErrors ? result.errors[k] : undefined}
          onDraft={f.type === "repeat" ? (open) => onDraft(k, open) : undefined}
        >
          {kids?.length ? kids.map(render) : null}
        </Field>
      );
    };
    return top.map(render);
  };

  const top = (
    <div className="topbar">
      <span className="planner">{planner.display}</span>
      <span className="secure"><LockIcon /> 암호화되어 안전하게 전달돼요</span>
    </div>
  );

  if (done)
    return (
      <main className="wrap">
        {top}
        <div className="card center" style={{ marginTop: 24, padding: "32px 22px" }}>
          <div className="done-icon"><DoneIcon /></div>
          {preview && <p className="notice" style={{ marginTop: 0 }}>미리보기라 실제로 제출되지 않았어요. 고객에게는 아래 화면이 보여요.</p>}
          <h1 className="title">제출이 완료되었습니다</h1>
          <p style={{ margin: "10px 0 0" }}>
            {planner.display}에게 안전하게 전달되었어요.
            <br />
            상담 때 이 내용을 바탕으로 안내드릴게요.
          </p>
          <div className="info" style={{ textAlign: "left", marginTop: 20 }}>
            · 이 창은 닫으셔도 돼요.
            <br />· 입력하신 정보는 제출일로부터 {retentionDays}일 후 자동 파기되며, 요청하시면 바로 파기해 드려요.
            {planner.phone && <><br />· 문의: {planner.phone}</>}
          </div>
        </div>
      </main>
    );

  const pct = step.key === "intro" ? 0 : step.key === "consent" ? 6 : step.key === "review" ? 100 : 8 + Math.round(((sectionSteps.indexOf(step as SectionStep) + 1) / (sectionSteps.length + 1)) * 88);
  const progressLabel = isSection(step)
    ? `${step.moduleNo} / ${moduleCount} · ${step.m.title}`
    : step.key === "consent"
      ? "개인정보 동의"
      : step.key === "review"
        ? "마지막 단계 · 입력 내용 확인"
        : "";

  const agreeAllOn = consent.required && (!has("optional") || consent.optional);

  return (
    <main className="wrap">
      {top}
      {step.key !== "intro" && (
        <div className="progress-wrap">
          <div className="progress-label">{progressLabel}</div>
          <div className="progress" aria-hidden><div style={{ width: `${pct}%` }} /></div>
        </div>
      )}

      {step.key === "intro" && (
        <div className="card">
          <h1 className="title">상담 준비를 위한<br />정보 입력을 부탁드려요</h1>
          <p className="sub" style={{ marginTop: 8 }}>
            안녕하세요, {planner.display}입니다. 더 정확한 상담을 준비하기 위해 몇 가지를 여쭤볼게요.
          </p>
          <ol className="steps3">
            <li><span className="n">1</span>개인정보 동의 확인</li>
            <li><span className="n">2</span>상담에 필요한 정보 입력 <span className="muted small">(약 3~5분)</span></li>
            <li><span className="n">3</span>입력 내용 확인 후 제출</li>
          </ol>
          <dl className="facts">
            <div><dt>받는 사람</dt><dd>{planner.display} 본인만 확인해요</dd></div>
            <div><dt>입력 내용</dt><dd>{modules.map((m) => m.title).join(", ")}</dd></div>
            <div><dt>보관 기간</dt><dd>제출일로부터 {retentionDays}일 후 자동 파기, 요청하시면 바로 파기해 드려요</dd></div>
            <div><dt>사용 기한</dt><dd>{fmtDate(expiresAt)}까지, 한 번만 제출할 수 있어요</dd></div>
          </dl>
          <div className="info">주민등록번호, 계좌·카드번호, 증권번호, 병력은 받지 않아요. 원하지 않으시면 입력하지 않으셔도 되고, 전화로 상담하셔도 괜찮아요.</div>
          {planner.phone && <p className="hint">문의: {planner.phone}</p>}
        </div>
      )}

      {step.key === "consent" && (
        <div className="card">
          <h1 className="title">개인정보 수집·이용에<br />동의해 주세요</h1>
          <p className="sub">필수 항목만 동의하셔도 진행할 수 있어요.</p>

          {has("optional") && (
            <label className={`agree-all ${agreeAllOn ? "on" : ""}`}>
              <input type="checkbox" checked={agreeAllOn} onChange={(e) => setConsent((c) => ({ ...c, required: e.target.checked, optional: e.target.checked }))} />
              <span className={`cbox ${agreeAllOn ? "on" : ""}`}>{agreeAllOn && <CheckIcon size={15} />}</span>
              필수·선택 항목에 모두 동의해요
            </label>
          )}
          {has("sensitive") && <p className="hint" style={{ margin: "0 2px" }}>건강 관련 참고 정보는 아래에서 따로 선택해 주세요.</p>}

          {consentDoc.blocks.map((b) => {
            const on = consent[b.kind];
            const items = b.items.length > 4 ? `${b.items.slice(0, 4).join(", ")} 등 ${b.items.length}개` : b.items.join(", ");
            return (
              <section key={b.kind} className={`c-block ${b.kind === "sensitive" ? "sensitive" : ""}`}>
                <div className="c-head">
                  <span className={`tag ${b.kind === "required" ? "tag-req" : b.kind === "sensitive" ? "tag-sens" : "tag-opt"}`}>
                    {b.kind === "required" ? "필수" : b.kind === "sensitive" ? "선택 · 민감정보" : "선택"}
                  </span>
                  <h3>{b.title.replace(/^\[.*?\]\s*/, "")}</h3>
                </div>
                <dl className="c-sum">
                  <div><dt>목적</dt><dd>{b.purpose}</dd></div>
                  <div><dt>항목</dt><dd>{items}</dd></div>
                  <div><dt>보관</dt><dd>{b.retention}</dd></div>
                </dl>
                <details className="more">
                  <summary>자세히 보기</summary>
                  <div className="full">
                    <div><b>수집 항목 전체</b><br />{b.items.join(", ")}</div>
                    <div><b>동의를 거부할 권리</b><br />{b.refusal}</div>
                    {b.note && <div>{b.note}</div>}
                  </div>
                </details>
                <label className={`c-check ${on ? "on" : ""}`}>
                  <input type="checkbox" checked={on} onChange={(e) => setConsent((c) => ({ ...c, [b.kind]: e.target.checked }))} />
                  <span className={`cbox ${on ? "on" : ""}`}>{on && <CheckIcon size={15} />}</span>
                  {b.kind === "required" ? "동의해요 (필수)" : "동의해요 (선택)"}
                </label>
                {b.kind === "required" && showErrors && !on && (
                  <div className="err" role="alert">필수 항목에 동의하셔야 다음으로 진행할 수 있어요.</div>
                )}
              </section>
            );
          })}
          <ul className="common-notes">
            {consentDoc.common.map((c) => <li key={c}>{c}</li>)}
          </ul>
          <p className="hint">동의 문구 버전 {consentDoc.version}</p>
        </div>
      )}

      {isSection(step) && (
        <div className="card">
          <h1 className="title">{step.s.title}</h1>
          {step.s.description && <p className="sub">{step.s.description}</p>}
          {step.first && step.m.notice && <div className="notice">{step.m.notice}</div>}
          {step.s.notice && <div className="notice">{step.s.notice}</div>}
          {step.first && step.m.sensitiveHint && !consent.sensitive && <div className="info">{step.m.sensitiveHint}</div>}
          {renderFields(step)}
          {draftWarn && (
            <div className="err" role="alert" style={{ marginTop: 16 }}>
              입력 중인 항목이 있어요. [추가] 또는 [취소]를 먼저 눌러 주세요.
            </div>
          )}
        </div>
      )}

      {step.key === "review" && (
        <div>
          <div className="card" style={{ marginBottom: 12 }}>
            <h1 className="title">입력하신 내용을<br />확인해 주세요</h1>
            <p className="sub">제출한 뒤에는 고칠 수 없어요. 고칠 부분이 있으면 [수정]을 눌러 주세요.</p>
          </div>
          {sectionSteps.map((st) => (
            <section className="rv-card" key={st.key}>
              <div className="rv-head">
                <div>
                  {st.m.title !== st.s.title && <div className="mod">{st.m.title}</div>}
                  <b>{st.s.title}</b>
                </div>
                <button type="button" className="btn btn-secondary btn-xs" onClick={() => { setReturnToReview(true); go(st.key); }}>수정</button>
              </div>
              <dl style={{ margin: 0 }}>
                {st.fields.map((f) => {
                  const v = result.values[answerKey(st.m.id, f.id)] as AnswerValue | undefined;
                  return (
                    <div className="rv-row" key={f.id}>
                      <dt>{f.label}</dt>
                      {v === undefined ? <dd className="none">입력 안 함</dd> : <dd>{formatValue(f, v)}</dd>}
                    </div>
                  );
                })}
              </dl>
            </section>
          ))}
          {serverMsg && <div className="err" role="alert" style={{ fontSize: 16 }}>{serverMsg}</div>}
        </div>
      )}

      <div className="cta-bar">
        <div className={`inner ${idx === 0 ? "single" : ""}`}>
          {idx > 0 && (
            <button type="button" className="btn btn-secondary" onClick={prev} disabled={submitting}>
              {returnToReview && isSection(step) ? "확인 화면으로" : "이전"}
            </button>
          )}
          {step.key === "review" ? (
            <button type="button" className="btn btn-primary" onClick={submit} disabled={submitting}>
              {submitting ? "제출 중…" : "입력 내용 제출하기"}
            </button>
          ) : (
            <button type="button" className="btn btn-primary" onClick={next}>
              {step.key === "intro" ? "시작하기" : returnToReview && isSection(step) ? "수정 완료" : "다음"}
            </button>
          )}
        </div>
      </div>
    </main>
  );
}
