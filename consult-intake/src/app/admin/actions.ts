"use server";

import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { appUrl, planner, retentionDays } from "@/lib/env";
import { inviteMessage } from "@/lib/message";
import { createRequest, destroyRequest, exportAiSummary, reissueLink } from "@/lib/service";
import { getStore } from "@/lib/store";

export interface LinkState {
  error?: string;
  link?: string;
  message?: string;
  expiresAt?: string;
  modules?: string[];
  alias?: string;
}

function toLinkState(token: string, expiresAt: string, modules: { title: string }[], alias: string): LinkState {
  const link = `${appUrl()}/f/${token}`;
  const p = planner();
  return {
    link,
    expiresAt,
    alias,
    modules: modules.map((m) => m.title),
    message: inviteMessage({ link, expiresAt, plannerName: p.name, plannerTitle: p.title, plannerPhone: p.phone, retentionDays: retentionDays() }),
  };
}

export async function createAction(_prev: LinkState, form: FormData): Promise<LinkState> {
  const actor = await requireAdmin();
  try {
    const alias = String(form.get("alias") ?? "");
    const r = await createRequest({ alias, modules: form.getAll("modules").map(String), validDays: Number(form.get("validDays") ?? 7) }, actor);
    return toLinkState(r.token, r.expiresAt, r.modules, alias.trim());
  } catch (e) {
    return { error: e instanceof Error ? e.message : "링크를 만들지 못했습니다." };
  }
}

export async function reissueAction(_prev: LinkState, form: FormData): Promise<LinkState> {
  const actor = await requireAdmin();
  try {
    const id = String(form.get("id") ?? "");
    const r = await reissueLink(id, Number(form.get("validDays") ?? 7), actor);
    const rec = await getStore().getRequest(id);
    return toLinkState(r.token, r.expiresAt, r.modules, rec?.alias ?? "");
  } catch (e) {
    return { error: e instanceof Error ? e.message : "링크를 다시 발급하지 못했습니다." };
  }
}

export async function destroyAction(_prev: { error?: string }, form: FormData): Promise<{ error?: string }> {
  const actor = await requireAdmin();
  const id = String(form.get("id") ?? "");
  const confirmAlias = String(form.get("confirmAlias") ?? "").trim();
  const rec = await getStore().getRequest(id);
  if (!rec) return { error: "이미 파기되었거나 없는 요청입니다." };
  if (confirmAlias !== rec.alias) return { error: "별칭이 일치하지 않습니다." };
  await destroyRequest(id, actor, "관리자 수동 파기");
  redirect("/admin?destroyed=1");
}

export interface ExportState {
  error?: string;
  exportedAt?: string;
  summaryId?: string;
}

export async function exportAiAction(_prev: ExportState, form: FormData): Promise<ExportState> {
  const actor = await requireAdmin();
  try {
    const r = await exportAiSummary(String(form.get("id") ?? ""), actor);
    return { exportedAt: new Date().toISOString(), summaryId: r.summaryId };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "내보내지 못했습니다." };
  }
}
