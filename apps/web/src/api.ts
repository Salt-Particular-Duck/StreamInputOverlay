/** Calls to the agent's layout API. Responses are validated with the same parser as files. */
import { type Layout, parseLayout } from "@sio/core";

export interface LayoutEntry {
  layout: Layout;
  builtin: boolean;
}

async function errorText(res: Response): Promise<string> {
  try {
    const body = (await res.json()) as { error?: unknown };
    if (typeof body.error === "string") return body.error;
  } catch {
    // not JSON
  }
  return `Request failed (${res.status}).`;
}

export async function listLayouts(): Promise<LayoutEntry[]> {
  const res = await fetch("/api/layouts", { cache: "no-store" });
  if (!res.ok) throw new Error(await errorText(res));
  const raw = (await res.json()) as unknown;
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((r: unknown) => {
    const layout = parseLayout(r);
    const builtin = typeof r === "object" && r !== null && (r as { builtin?: unknown }).builtin;
    return layout ? [{ layout, builtin: builtin === true }] : [];
  });
}

export async function getLayout(id: string): Promise<Layout | null> {
  const res = await fetch(`/api/layouts/${encodeURIComponent(id)}`, { cache: "no-store" });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(await errorText(res));
  return parseLayout(await res.json());
}

export async function saveLayout(layout: Layout): Promise<Layout> {
  const res = await fetch(`/api/layouts/${encodeURIComponent(layout.id)}`, {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(layout),
  });
  if (!res.ok) throw new Error(await errorText(res));
  const saved = parseLayout(await res.json());
  if (!saved) throw new Error("The agent returned an invalid layout.");
  return saved;
}

export async function deleteLayout(id: string): Promise<void> {
  const res = await fetch(`/api/layouts/${encodeURIComponent(id)}`, { method: "DELETE" });
  if (!res.ok) throw new Error(await errorText(res));
}

export const overlayUrl = (id: string) =>
  `${location.origin}/overlay.html?layout=${encodeURIComponent(id)}`;

export const editorUrl = (params: { layout?: string; from?: string }) => {
  const q = new URLSearchParams(params as Record<string, string>).toString();
  return `/editor.html${q ? `?${q}` : ""}`;
};
