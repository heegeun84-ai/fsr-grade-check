"use client";

import { useEffect, useState } from "react";
import type { FieldDef } from "@/lib/schema-types";
import { checkValue, choiceOptions, formatDateInput, formatMonthInput, formatTelInput } from "@/lib/validate";
import { AlertIcon, CheckIcon } from "./icons";

export function ErrorText({ id, msg }: { id: string; msg?: string }) {
  if (!msg) return null;
  return (
    <div className="err" id={`${id}-err`} role="alert">
      <AlertIcon />
      <span>{msg}</span>
    </div>
  );
}

function Label({ f, htmlFor, as = "label" }: { f: FieldDef; htmlFor?: string; as?: "label" | "legend" }) {
  const optional = !f.required || f.sensitive;
  const inner = (
    <>
      {f.label}
      {optional && <span className="opt">(선택)</span>}
    </>
  );
  return as === "legend" ? (
    <legend className="field-label">{inner}</legend>
  ) : (
    <label className="field-label" htmlFor={htmlFor}>
      {inner}
    </label>
  );
}

interface FieldProps {
  id: string;
  field: FieldDef;
  value: unknown;
  error?: string;
  onChange: (v: unknown) => void;
  /** 조건부로 열리는 하위 질문 */
  children?: React.ReactNode;
  onDraft?: (open: boolean) => void;
}

/** 입력 유형별 필드. 라벨은 항상 입력창 위에 고정하고, 선택 항목에만 '(선택)'을 표시한다. */
export function Field({ id, field: f, value, error, onChange, children, onDraft }: FieldProps) {
  const str = typeof value === "string" ? value : "";
  const describedBy = [f.help ? `${id}-help` : "", error ? `${id}-err` : ""].filter(Boolean).join(" ") || undefined;
  // 오류가 보일 때는 같은 내용을 반복하지 않도록 도움말을 숨긴다.
  const help = f.help && !error ? <div className="hint" id={`${id}-help`}>{f.help}</div> : null;

  if (f.type === "radio" || f.type === "yesno" || f.type === "checkbox") {
    const opts = choiceOptions(f);
    const multi = f.type === "checkbox";
    const arr = Array.isArray(value) ? (value as string[]) : [];
    // 짧은 선택지 2~3개만 가로 배치. "잘 모르겠음"처럼 긴 선택지가 섞이면 세로 목록(줄바꿈 방지)
    const short = !multi && opts.length <= 3 && opts.every((o) => o.length <= (opts.length === 2 ? 6 : 4));
    return (
      <fieldset className="field" style={{ border: 0, padding: 0, margin: undefined }} data-field={id} aria-describedby={describedBy}>
        <Label f={f} as="legend" />
        {help}
        <div className={`choices ${short ? "split" : ""}`} style={short ? ({ "--cols": opts.length } as React.CSSProperties) : undefined}>
          {opts.map((o) => {
            const on = multi ? arr.includes(o) : str === o;
            return (
              <label key={o} className={`chip ${on ? "on" : ""}`}>
                <input
                  type={multi ? "checkbox" : "radio"}
                  name={id}
                  checked={on}
                  onChange={(e) => onChange(multi ? (e.target.checked ? [...arr, o] : arr.filter((x) => x !== o)) : o)}
                />
                <span className={`box ${multi ? "" : "round"}`}><CheckIcon size={13} /></span>
                <span>{o}</span>
              </label>
            );
          })}
        </div>
        <ErrorText id={id} msg={error} />
        {children && <div className="reveal">{children}</div>}
      </fieldset>
    );
  }

  if (f.type === "repeat")
    return (
      <div className="field" data-field={id}>
        <div className="field-label">
          {f.label}
          <span className="opt">(선택)</span>
        </div>
        {help}
        <div style={{ marginTop: 12 }}>
          <RepeatList field={f} value={Array.isArray(value) ? (value as Record<string, string>[]) : []} onChange={onChange} onDraft={onDraft} />
        </div>
        <ErrorText id={id} msg={error} />
      </div>
    );

  let input: React.ReactNode;
  const common = {
    id,
    className: `inp ${error ? "invalid" : ""}`,
    "aria-invalid": error ? true : undefined,
    "aria-describedby": describedBy,
  } as const;

  if (f.type === "textarea") {
    input = <textarea {...common} value={str} maxLength={f.maxLength ?? 1000} placeholder={f.placeholder} onChange={(e) => onChange(e.target.value)} />;
  } else if (f.type === "select") {
    input = (
      <select {...common} value={str} onChange={(e) => onChange(e.target.value)}>
        <option value="">선택해 주세요</option>
        {choiceOptions(f).map((o) => <option key={o} value={o}>{o}</option>)}
      </select>
    );
  } else {
    const fmt =
      f.type === "tel" ? formatTelInput : f.type === "date" ? formatDateInput : f.type === "month" ? formatMonthInput : (s: string) => s;
    const numeric = f.type === "tel" || f.type === "date" || f.type === "month" || f.type === "number";
    const ph =
      f.placeholder ?? (f.type === "date" ? "예: 19850301" : f.type === "month" ? "예: 202705" : f.type === "tel" ? "예: 01012345678" : undefined);
    const el = (
      <input
        {...common}
        type={f.type === "email" ? "email" : f.type === "tel" ? "tel" : "text"}
        inputMode={numeric ? "numeric" : f.type === "email" ? "email" : undefined}
        value={str}
        placeholder={ph}
        maxLength={f.type === "date" ? 10 : f.type === "month" ? 7 : f.type === "tel" ? 13 : (f.maxLength ?? 200)}
        autoComplete={f.type === "tel" ? "tel" : f.type === "email" ? "email" : f.id === "name" ? "name" : "off"}
        onChange={(e) => onChange(fmt(e.target.value))}
      />
    );
    input = f.unit ? <div className="with-unit">{el}<span className="unit">{f.unit}</span></div> : el;
  }

  return (
    <div className="field" data-field={id}>
      <Label f={f} htmlFor={id} />
      {input}
      {help}
      <ErrorText id={id} msg={error} />
      {children && <div className="reveal">{children}</div>}
    </div>
  );
}

/** '1건 입력 → 요약 카드 누적' (Add to a list) */
function RepeatList({ field, value, onChange, onDraft }: { field: FieldDef; value: Record<string, string>[]; onChange: (v: unknown) => void; onDraft?: (open: boolean) => void }) {
  const subs = field.fields ?? [];
  const max = field.maxItems ?? 10;
  const [editing, setEditing] = useState<number | null>(null); // -1 = 새 항목
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [errs, setErrs] = useState<Record<string, string>>({});
  const noun = field.label.replace(/^(현재 )?/, "").replace(/ 구성$/, "").replace(/ 중인 /, " ");

  useEffect(() => {
    onDraft?.(editing !== null);
  }, [editing, onDraft]);

  const summary = (it: Record<string, string>) =>
    subs
      .filter((s) => it[s.id])
      .map((s) => (s.unit ? `${it[s.id]}${s.unit}` : s.label.includes("만원") ? `월 ${it[s.id]}만원` : s.label.includes("연도") ? `${it[s.id]}년생` : it[s.id]))
      .join(" · ");

  const open = (i: number) => {
    setEditing(i);
    setDraft(i >= 0 ? { ...value[i] } : {});
    setErrs({});
  };
  const save = () => {
    const e: Record<string, string> = {};
    const out: Record<string, string> = {};
    for (const s of subs) {
      const [v, err] = checkValue({ ...s, required: false }, draft[s.id]);
      if (err) e[s.id] = err;
      else if (typeof v === "string") out[s.id] = v;
    }
    if (Object.keys(out).length === 0 && Object.keys(e).length === 0) e[subs[0].id] = "한 가지 이상 입력해 주세요.";
    setErrs(e);
    if (Object.keys(e).length) return;
    onChange(editing === -1 ? [...value, out] : value.map((x, j) => (j === editing ? out : x)));
    setEditing(null);
  };

  return (
    <div>
      {value.map((it, i) =>
        editing === i ? null : (
          <div className="item-card" key={i}>
            <span className="txt">{summary(it)}</span>
            {editing === null && (
              <span className="item-actions">
                <button type="button" className="btn btn-secondary btn-xs" onClick={() => open(i)}>수정</button>
                <button type="button" className="btn btn-secondary btn-xs" onClick={() => onChange(value.filter((_, j) => j !== i))}>삭제</button>
              </span>
            )}
          </div>
        ),
      )}

      {editing !== null && (
        <div className="editor" data-editor>
          {subs.map((s) => {
            const sid = `${field.id}-draft-${s.id}`;
            return (
              <div className="field" key={s.id}>
                <label className="field-label" htmlFor={sid}>{s.label}</label>
                {s.type === "select" ? (
                  <select id={sid} className={`inp ${errs[s.id] ? "invalid" : ""}`} value={draft[s.id] ?? ""} onChange={(e) => setDraft({ ...draft, [s.id]: e.target.value })}>
                    <option value="">선택해 주세요</option>
                    {(s.options ?? []).map((o) => <option key={o} value={o}>{o}</option>)}
                  </select>
                ) : (
                  <input
                    id={sid}
                    className={`inp ${errs[s.id] ? "invalid" : ""}`}
                    type="text"
                    inputMode={s.type === "number" ? "numeric" : undefined}
                    placeholder={s.placeholder}
                    value={draft[s.id] ?? ""}
                    onChange={(e) => setDraft({ ...draft, [s.id]: e.target.value })}
                  />
                )}
                <ErrorText id={sid} msg={errs[s.id]} />
              </div>
            );
          })}
          <div className="row-btns">
            <button type="button" className="btn btn-secondary" onClick={() => setEditing(null)}>취소</button>
            <button type="button" className="btn btn-primary" onClick={save}>{editing === -1 ? "추가" : "수정 완료"}</button>
          </div>
        </div>
      )}

      {editing === null && value.length < max && (
        <button type="button" className="btn btn-outline" onClick={() => open(-1)}>
          + {noun} {value.length ? "더 " : ""}추가하기
        </button>
      )}
    </div>
  );
}
