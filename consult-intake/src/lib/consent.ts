import "server-only";
import fs from "node:fs";
import path from "node:path";
import YAML from "yaml";
import type { ConsentKind, ModuleDef } from "./schema-types";
import { consentKindOf } from "./validate";
import { sha256Hex } from "./crypto";

interface ConsentPart {
  title: string;
  purpose: string;
  retention: string;
  refusal: string;
  note?: string;
}

interface ConsentConfig {
  version: string;
  required: ConsentPart;
  optional: ConsentPart;
  sensitive: ConsentPart;
  common: string[];
}

export interface ConsentBlock extends ConsentPart {
  kind: ConsentKind;
  items: string[];
}

export interface ConsentDoc {
  version: string;
  blocks: ConsentBlock[];
  common: string[];
  /** 고객에게 보여준 문구 전체의 해시(동의 문구 증빙) */
  textHash: string;
}

function loadConfig(): ConsentConfig {
  const file = path.join(process.cwd(), "config", "consent.yaml");
  return YAML.parse(fs.readFileSync(/*turbopackIgnore: true*/ file, "utf8")) as ConsentConfig;
}

/** 선택된 모듈의 필드로부터 동의 항목 목록을 만든다. 항목이 없는 범주(예: 민감)는 표시하지 않는다. */
export function buildConsentDoc(modules: ModuleDef[], retentionDays: number, plannerDisplay: string): ConsentDoc {
  const cfg = loadConfig();
  const sub = (s: string) => s.replaceAll("{retentionDays}", String(retentionDays)).replaceAll("{planner}", plannerDisplay);
  const items: Record<ConsentKind, string[]> = { required: [], optional: [], sensitive: [] };
  for (const m of modules)
    for (const s of m.sections)
      for (const f of s.fields) {
        const k = consentKindOf(f);
        const label = f.type === "repeat" ? `${f.label}(${(f.fields ?? []).map((x) => x.label.replace(/\(.*\)/, "")).join("·")})` : f.label;
        const short = m.consentItem ?? f.item ?? label.replace(/\(.*?(경우|아시는|예정일)\)/, "").replace(/[?？]$/, "");
        if (!items[k].includes(short)) items[k].push(short);
      }
  const blocks: ConsentBlock[] = (["required", "optional", "sensitive"] as ConsentKind[])
    .filter((k) => items[k].length > 0)
    .map((k) => {
      const p = cfg[k];
      return {
        kind: k,
        title: sub(p.title),
        purpose: sub(p.purpose),
        retention: sub(p.retention),
        refusal: sub(p.refusal),
        note: p.note ? sub(p.note) : undefined,
        items: items[k],
      };
    });
  const common = cfg.common.map(sub);
  const textHash = sha256Hex(JSON.stringify({ v: cfg.version, blocks, common }));
  return { version: cfg.version, blocks, common, textHash };
}
