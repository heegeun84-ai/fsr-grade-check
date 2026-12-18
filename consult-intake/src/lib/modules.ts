import "server-only";
import fs from "node:fs";
import path from "node:path";
import YAML from "yaml";
import type { FieldDef, FieldType, ModuleDef } from "./schema-types";

const TYPES: FieldType[] = ["text", "textarea", "tel", "email", "date", "month", "number", "radio", "select", "checkbox", "yesno", "repeat"];
const CHOICE_TYPES: FieldType[] = ["radio", "select", "checkbox"];
const ID_RE = /^[a-z][a-zA-Z0-9_-]*$/;

export function defaultModulesDir(): string {
  return path.join(process.cwd(), "modules");
}

function checkField(file: string, f: FieldDef, seen: Set<string>, inRepeat = false): string[] {
  const errs: string[] = [];
  const where = `${file} › ${f.id ?? "(id 없음)"}`;
  if (!f.id || !ID_RE.test(f.id)) errs.push(`${where}: id가 올바르지 않습니다.`);
  if (seen.has(f.id)) errs.push(`${where}: id가 중복됩니다.`);
  if (!f.label) errs.push(`${where}: label이 없습니다.`);
  if (!f.purpose && !inRepeat) errs.push(`${where}: purpose(수집 목적)가 없습니다.`);
  if (!TYPES.includes(f.type)) errs.push(`${where}: 알 수 없는 type '${f.type}'`);
  if (CHOICE_TYPES.includes(f.type) && (!f.options || f.options.length === 0)) errs.push(`${where}: options가 필요합니다.`);
  if (f.type === "repeat") {
    if (inRepeat) errs.push(`${where}: repeat 안에 repeat는 쓸 수 없습니다.`);
    if (!f.fields?.length) errs.push(`${where}: repeat에는 fields가 필요합니다.`);
    const sub = new Set<string>();
    for (const s of f.fields ?? []) {
      errs.push(...checkField(file, s, sub, true));
      sub.add(s.id);
    }
  }
  if (f.showIf && !seen.has(f.showIf.field)) errs.push(`${where}: showIf가 앞쪽에 없는 필드 '${f.showIf.field}'를 참조합니다.`);
  return errs;
}

export function parseModule(file: string, text: string): ModuleDef {
  const data = (file.endsWith(".json") ? JSON.parse(text) : YAML.parse(text)) as ModuleDef;
  const errs: string[] = [];
  if (!data?.id || !ID_RE.test(data.id)) errs.push(`${file}: 모듈 id가 올바르지 않습니다.`);
  if (!data?.title) errs.push(`${file}: title이 없습니다.`);
  if (!Array.isArray(data?.sections) || data.sections.length === 0) errs.push(`${file}: sections가 없습니다.`);
  const seen = new Set<string>();
  for (const sec of data?.sections ?? []) {
    if (!sec.title) errs.push(`${file}: 섹션 title이 없습니다.`);
    if (sec.showIf && !seen.has(sec.showIf.field)) errs.push(`${file}: 섹션 '${sec.title}' showIf가 앞쪽에 없는 필드를 참조합니다.`);
    for (const f of sec.fields ?? []) {
      errs.push(...checkField(file, f, seen));
      seen.add(f.id);
      // 민감 필드는 별도(선택) 동의 대상이므로 필수로 둘 수 없다.
      if (f.sensitive) f.required = false;
    }
  }
  if (errs.length) throw new Error("모듈 스키마 오류:\n" + errs.join("\n"));
  return { ...data, version: data.version ?? 1, order: data.order ?? 100, enabled: data.enabled ?? true };
}

let cache: ModuleDef[] | null = null;

/** modules 폴더 최상위의 *.yaml|*.yml|*.json 파일을 모두 읽는다. 파일 하나 추가 = 모듈 하나 추가. */
export function loadModules(dir = defaultModulesDir()): ModuleDef[] {
  const useCache = dir === defaultModulesDir() && process.env.NODE_ENV === "production";
  if (useCache && cache) return cache;
  const files = fs.readdirSync(/*turbopackIgnore: true*/ dir).filter((f) => /\.(ya?ml|json)$/.test(f)).sort();
  const mods = files.map((f) => parseModule(f, fs.readFileSync(/*turbopackIgnore: true*/ path.join(/*turbopackIgnore: true*/ dir, f), "utf8"))).filter((m) => m.enabled !== false);
  const ids = new Set<string>();
  for (const m of mods) {
    if (ids.has(m.id)) throw new Error(`모듈 id 중복: ${m.id}`);
    ids.add(m.id);
  }
  mods.sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));
  if (useCache) cache = mods;
  return mods;
}

/** 요청에 저장된 모듈 id 목록 → 정의 (공통 모듈은 항상 포함, 순서는 정의 순서) */
export function resolveModules(ids: string[], dir?: string): ModuleDef[] {
  const all = loadModules(dir);
  return all.filter((m) => m.locked || ids.includes(m.id));
}
