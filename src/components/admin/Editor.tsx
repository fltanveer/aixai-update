"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import type { EditablePost, PublishResult, Status } from "@/lib/admin/posts";
import { slugify } from "@/lib/slug";

type Props = { initial: EditablePost; isNew: boolean; status: Status; onSite: boolean; reviewUrl?: string; tags: string[] };
type Notice = { kind: "ok" | "error" | "busy"; text: string; line?: number; link?: { href: string; label: string } } | null;

const STATUS_LABEL: Record<Status, string> = {
  published: "Published",
  review: "In review",
  changed: "Unpublished changes",
  unpublished: "Not published",
  draft: "Draft",
};
const STATUS_DOT: Record<Status, string> = { published: "", review: "!bg-edge", changed: "!bg-acc", unpublished: "!bg-line", draft: "!bg-line" };

const REVIEW_STEP = "One more step: on the GitHub page that opens, press “Create pull request”. The site administrator then approves it and it goes live.";

async function api<T>(url: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(url, { ...init, headers: { "X-Blog-Admin": "1", ...(init.body instanceof FormData ? {} : { "Content-Type": "application/json" }), ...init.headers } });
  const data = await res.json().catch(() => ({ error: `Request failed (${res.status})` }));
  if (!res.ok) throw Object.assign(new Error(data.error ?? `Request failed (${res.status})`), { detail: data.detail });
  return data as T;
}

/* Markdown helpers that act on the textarea selection. */
type Edit = { text: string; start: number; end: number };
function wrap(v: string, s: number, e: number, before: string, after = before, placeholder = "text"): Edit {
  const sel = v.slice(s, e) || placeholder;
  return { text: v.slice(0, s) + before + sel + after + v.slice(e), start: s + before.length, end: s + before.length + sel.length };
}
function prefixLines(v: string, s: number, e: number, prefix: (i: number) => string): Edit {
  const ls = v.lastIndexOf("\n", s - 1) + 1;
  const le = v.indexOf("\n", e) === -1 ? v.length : v.indexOf("\n", e);
  const lines = v.slice(ls, le).split("\n");
  const out = lines.map((l, i) => prefix(i) + l.replace(/^(#{2,3} |> |- |\d+\. )/, "")).join("\n");
  return { text: v.slice(0, ls) + out + v.slice(le), start: ls, end: ls + out.length };
}

/*
 * When a new post is saved for the first time, the URL changes from /admin/new to /admin/<slug>, and the dev
 * server then re-renders the page for that URL, which mounts a fresh editor. The editor's in-memory state
 * (open tab, message, anything typed since) is handed over to that fresh instance so nothing is lost.
 */
type Snapshot = {
  opened: string | null; status: Status; onSite: boolean; reviewUrl?: string; slug: string; slugTouched: boolean;
  meta: EditablePost["meta"]; body: string; dirty: boolean; notice: Notice; tab: "write" | "preview";
};
// Registered at the first save; read by the new instance, which renders while the old one is still mounted.
let handover: { slug: string; at: number; read: () => Snapshot } | null = null;

const peekHandover = (slug: string): Snapshot | null =>
  handover && handover.slug === slug && Date.now() - handover.at < 30_000 ? handover.read() : null;

export default function Editor({ initial, isNew, status: initialStatus, onSite: initialOnSite, reviewUrl: initialReviewUrl, tags }: Props) {
  const router = useRouter();
  const [carried] = useState(() => (isNew ? null : peekHandover(initial.slug)));
  const [opened, setOpened] = useState<string | null>(carried ? carried.opened : isNew ? null : initial.slug);
  const [status, setStatus] = useState<Status>(carried?.status ?? initialStatus);
  const [onSite, setOnSite] = useState(carried?.onSite ?? initialOnSite);
  const [reviewUrl, setReviewUrl] = useState(carried ? carried.reviewUrl : initialReviewUrl);
  const [saveKey, setSaveKey] = useState("Ctrl+S");
  const [slug, setSlug] = useState(carried?.slug ?? initial.slug);
  const [slugTouched, setSlugTouched] = useState(carried?.slugTouched ?? !isNew);
  const [meta, setMeta] = useState(carried?.meta ?? initial.meta);
  const [body, setBody] = useState(carried?.body ?? initial.body);
  const [dirty, setDirty] = useState(carried?.dirty ?? false);
  const [notice, setNotice] = useState<Notice>(carried?.notice ?? null);
  const [tab, setTab] = useState<"write" | "preview">(carried?.tab ?? "write");
  const [previewKey, setPreviewKey] = useState(0);
  const [previewReady, setPreviewReady] = useState(true);

  const latest = useRef<Snapshot | null>(null);
  latest.current = { opened, status, onSite, reviewUrl, slug, slugTouched, meta, body, dirty, notice, tab };
  useEffect(() => {
    if (carried) handover = null;
  }, [carried]);
  const ta = useRef<HTMLTextAreaElement>(null);
  const busy = notice?.kind === "busy";
  const slugLocked = onSite;
  const live = onSite;

  useEffect(() => {
    if (/Mac|iPhone|iPad/.test(navigator.platform)) setSaveKey("⌘S");
  }, []);

  const set = <K extends keyof typeof meta>(k: K, v: (typeof meta)[K]) => {
    setMeta((m) => ({ ...m, [k]: v }));
    setDirty(true);
  };

  // Warn before leaving with unsaved edits.
  useEffect(() => {
    if (!dirty) return;
    const onLeave = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", onLeave);
    return () => window.removeEventListener("beforeunload", onLeave);
  }, [dirty]);

  const payload = useCallback((action: "save" | "publish" | "unpublish") => JSON.stringify({ action, slug, meta, body }), [slug, meta, body]);

  const afterWrite = (saved: string) => {
    if (saved !== opened) {
      if (!opened) handover = { slug: saved, at: Date.now(), read: () => latest.current! };
      setOpened(saved);
      window.history.replaceState(null, "", `/admin/${saved}`);
    }
    setDirty(false);
    setPreviewReady(false);
    // A brand-new file takes the dev server a few seconds to pick up; reload the preview once the page answers.
    (async () => {
      for (let i = 0; i < 40; i++) {
        const ok = await fetch(`/blog/${saved}`, { method: "HEAD", cache: "no-store" }).then((r) => r.ok, () => false);
        if (ok) break;
        await new Promise((r) => setTimeout(r, 500));
      }
      setPreviewKey((k) => k + 1);
      setPreviewReady(true);
    })();
  };

  const fail = (e: unknown) => {
    const err = e as Error & { detail?: { line?: number } };
    setNotice({ kind: "error", text: err.message, line: err.detail?.line });
    if (err.detail?.line) goToLine(err.detail.line);
  };

  const save = useCallback(async () => {
    setNotice({ kind: "busy", text: "Saving…" });
    try {
      const { slug: saved } = await api<{ slug: string }>(`/admin/api/posts/${opened ?? "new"}`, { method: "PUT", body: payload("save") });
      afterWrite(saved);
      if (onSite) setStatus("changed");
      else if (!meta.draft) setStatus("unpublished");
      setNotice({ kind: "ok", text: onSite ? "Saved on this computer. Press “Update live post” to send the change." : "Saved on this computer." });
      return true;
    } catch (e) {
      fail(e);
      return false;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [opened, payload, onSite, meta.draft]);

  async function publish(action: "publish" | "unpublish") {
    const title = meta.title.trim() || "this post";
    const question =
      action === "publish"
        ? `${live ? "Update" : "Publish"} “${title}”?\n\nIt is sent to GitHub. If you can publish directly it goes live in a minute or two; otherwise it goes to the site administrator for approval.`
        : `Unpublish “${title}”?\n\nIt goes back to being a draft and leaves the live site (after approval, if your posts are reviewed).`;
    if (!window.confirm(question)) return;
    setNotice({ kind: "busy", text: action === "publish" ? "Sending to GitHub…" : "Unpublishing…" });
    try {
      const r = await api<PublishResult>(`/admin/api/posts/${opened ?? "new"}`, { method: "PUT", body: payload(action) });
      afterWrite(r.slug);
      setMeta((m) => ({ ...m, draft: action === "unpublish" ? true : undefined }));
      if (r.mode === "review") {
        setStatus("review");
        setReviewUrl(r.reviewUrl);
        setNotice({ kind: "ok", text: `Sent for review. ${REVIEW_STEP}`, link: r.reviewUrl ? { href: r.reviewUrl, label: "Open the pull request page ↗" } : undefined });
        if (r.reviewUrl) window.open(r.reviewUrl, "_blank", "noopener");
        return;
      }
      if (r.mode === "live") setOnSite(true);
      setStatus(action === "publish" ? "published" : "draft");
      setNotice({
        kind: "ok",
        text:
          r.mode === "none"
            ? "Nothing to send: the live site already has this version."
            : action === "publish"
              ? "Published. The live site updates in a minute or two."
              : "Unpublished. It leaves the live site in a minute or two.",
      });
    } catch (e) {
      fail(e);
    }
  }

  async function remove() {
    if (!opened) return router.push("/admin");
    const q = live
      ? `Delete “${meta.title}”?\n\nIt is also removed from the live site (after approval, if your posts are reviewed). Its images are kept.`
      : `Delete “${meta.title}”? This cannot be undone.`;
    if (!window.confirm(q)) return;
    setNotice({ kind: "busy", text: "Deleting…" });
    try {
      const r = await api<PublishResult | { removedLocally: true }>(`/admin/api/posts/${opened}`, { method: "DELETE" });
      setDirty(false);
      if ("mode" in r && r.mode === "review") {
        setNotice({ kind: "ok", text: `Deleted here, and the removal was sent for review. ${REVIEW_STEP}`, link: r.reviewUrl ? { href: r.reviewUrl, label: "Open the pull request page ↗" } : undefined });
        if (r.reviewUrl) window.open(r.reviewUrl, "_blank", "noopener");
        return;
      }
      router.push("/admin");
      router.refresh();
    } catch (e) {
      fail(e);
    }
  }

  // ⌘S / Ctrl+S saves.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        if (!busy) save();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [save, busy]);

  /* ----- body editing ----- */

  function apply(fn: (v: string, s: number, e: number) => Edit) {
    const el = ta.current;
    if (!el) return;
    const r = fn(el.value, el.selectionStart, el.selectionEnd);
    setBody(r.text);
    setDirty(true);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(r.start, r.end);
    });
  }

  function goToLine(line: number) {
    setTab("write");
    requestAnimationFrame(() => {
      const el = ta.current;
      if (!el) return;
      const start = el.value.split("\n").slice(0, line - 1).join("\n").length + (line > 1 ? 1 : 0);
      const end = el.value.indexOf("\n", start);
      el.focus();
      el.setSelectionRange(start, end === -1 ? el.value.length : end);
    });
  }

  async function upload(file: File): Promise<string | null> {
    const form = new FormData();
    form.set("file", file);
    form.set("slug", slug || "unsorted");
    setNotice({ kind: "busy", text: `Uploading ${file.name}…` });
    try {
      const { url } = await api<{ url: string }>("/admin/api/upload", { method: "POST", body: form });
      setNotice(null);
      return url;
    } catch (e) {
      fail(e);
      return null;
    }
  }

  async function insertImages(files: File[]) {
    for (const f of files.filter((f) => f.type.startsWith("image/"))) {
      const url = await upload(f);
      if (url) apply((v, s, e) => {
        const alt = "Describe the image";
        const lead = s > 0 && v[s - 1] !== "\n" ? "\n\n" : "";
        const md = `${lead}![${alt}](${url})\n\n`;
        return { text: v.slice(0, s) + md + v.slice(e), start: s + lead.length + 2, end: s + lead.length + 2 + alt.length };
      });
    }
  }

  const pick = (accept: string, then: (files: File[]) => void) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = accept;
    input.onchange = () => input.files && then([...input.files]);
    input.click();
  };

  const words = body.split(/\s+/).filter(Boolean).length;
  const tools: { label: string; title: string; run: () => void }[] = [
    { label: "H2", title: "Section heading", run: () => apply((v, s, e) => prefixLines(v, s, e, () => "## ")) },
    { label: "H3", title: "Sub-heading", run: () => apply((v, s, e) => prefixLines(v, s, e, () => "### ")) },
    { label: "B", title: "Bold (⌘B)", run: () => apply((v, s, e) => wrap(v, s, e, "**")) },
    { label: "I", title: "Italic (⌘I)", run: () => apply((v, s, e) => wrap(v, s, e, "_")) },
    { label: "Link", title: "Link (⌘K)", run: () => apply((v, s, e) => { const r = wrap(v, s, e, "[", "](https://)", "link text"); return { ...r, start: r.end + 2, end: r.end + 10 }; }) },
    { label: "• List", title: "Bulleted list", run: () => apply((v, s, e) => prefixLines(v, s, e, () => "- ")) },
    { label: "1. List", title: "Numbered list", run: () => apply((v, s, e) => prefixLines(v, s, e, (i) => `${i + 1}. `)) },
    { label: "Quote", title: "Pull quote", run: () => apply((v, s, e) => prefixLines(v, s, e, () => "> ")) },
    { label: "Image", title: "Upload and insert an image", run: () => pick("image/*", insertImages) },
  ];

  const onBodyKey = (e: React.KeyboardEvent) => {
    if (!(e.metaKey || e.ctrlKey)) return;
    const k = e.key.toLowerCase();
    const t = k === "b" ? tools[2] : k === "i" ? tools[3] : k === "k" ? tools[4] : null;
    if (t) {
      e.preventDefault();
      t.run();
    }
  };

  const descLen = meta.description.length;

  return (
    <div className="grid gap-10 lg:grid-cols-12">
      {/* ----- main column ----- */}
      <div className="min-w-0 lg:col-span-8">
        <Link href="/admin" className="lnk text-sm text-muted">← All posts</Link>

        <label className="mt-6 block">
          <span className="sr-only">Title</span>
          <textarea
            rows={1}
            value={meta.title}
            placeholder="Post title"
            onChange={(e) => {
              set("title", e.target.value.replace(/\n/g, " "));
              if (!slugTouched) setSlug(slugify(e.target.value));
            }}
            className="d h1 w-full resize-none bg-transparent outline-none placeholder:text-line"
            style={{ fieldSizing: "content" } as React.CSSProperties}
          />
        </label>

        <label className="mt-4 block">
          <span className="mod-t flex justify-between">
            <span>Description</span>
            <span className={descLen > 160 ? "text-crit" : ""}>{descLen}/160</span>
          </span>
          <textarea
            rows={2}
            value={meta.description}
            placeholder="One or two sentences for the blog index, search results and link previews."
            onChange={(e) => set("description", e.target.value.replace(/\n/g, " "))}
            className="mt-2 w-full resize-none rounded-in border border-line bg-surface px-4 py-3 text-lg text-muted outline-none focus:border-ink"
            style={{ fieldSizing: "content" } as React.CSSProperties}
          />
        </label>

        <div className="mod mt-8 overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-3 py-2">
            <div role="tablist" className="flex gap-1">
              {(["write", "preview"] as const).map((t) => (
                <button
                  key={t}
                  role="tab"
                  aria-selected={tab === t}
                  onClick={async () => {
                    if (t === "preview" && (dirty || !opened) && !(await save())) return;
                    setTab(t);
                  }}
                  className={"rounded-ctl px-3 py-1.5 text-sm capitalize " + (tab === t ? "bg-s2 text-ink" : "text-muted hover:text-ink")}
                >
                  {t}
                </button>
              ))}
            </div>
            {tab === "write" && (
              <div className="flex flex-wrap gap-1" aria-label="Formatting">
                {tools.map((t) => (
                  <button key={t.label} type="button" title={t.title} onClick={t.run} className="rounded-ctl px-2.5 py-1.5 text-sm text-muted hover:bg-s2 hover:text-ink">
                    {t.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          {tab === "write" ? (
            <textarea
              ref={ta}
              value={body}
              onChange={(e) => {
                setBody(e.target.value);
                setDirty(true);
              }}
              onKeyDown={onBodyKey}
              onPaste={(e) => {
                const files = [...e.clipboardData.files];
                if (files.some((f) => f.type.startsWith("image/"))) {
                  e.preventDefault();
                  insertImages(files);
                }
              }}
              onDrop={(e) => {
                const files = [...e.dataTransfer.files];
                if (files.length) {
                  e.preventDefault();
                  insertImages(files);
                }
              }}
              spellCheck
              placeholder={"Write in Markdown.\n\n## A section heading\n\nA paragraph. **Bold**, _italic_, [a link](https://example.com).\n\n- A list item\n\n> A pull quote\n\nDrop or paste images straight in."}
              className="block min-h-[60vh] w-full resize-y bg-surface px-6 py-5 font-mono text-[15px] leading-7 text-ink outline-none placeholder:text-muted/60"
            />
          ) : previewReady ? (
            <iframe key={previewKey} title="Preview" src={`/blog/${opened}`} className="block h-[75vh] w-full bg-canvas" />
          ) : (
            <p className="flex h-[75vh] items-center justify-center text-sm text-muted">Preparing preview…</p>
          )}

          <div className="flex justify-between border-t border-line px-6 py-2.5 text-sm text-muted">
            <span>{words} words · {Math.max(1, Math.round(words / 220))} min read</span>
            <span>{dirty ? "Unsaved changes" : opened ? "Saved" : "Not saved yet"}</span>
          </div>
        </div>
      </div>

      {/* ----- sidebar ----- */}
      <aside className="lg:col-span-4">
        <div className="space-y-5 lg:sticky lg:top-24">
          <div className="mod p-5">
            <p className="st">
              <i className={STATUS_DOT[status]} aria-hidden="true" />
              {STATUS_LABEL[status]}
            </p>
            {status === "review" && !notice && (
              <p className="mt-2 text-sm text-muted">
                Waiting for the site administrator to approve it.{" "}
                {reviewUrl && <a href={reviewUrl} target="_blank" rel="noreferrer" className="lnk">Pull request page ↗</a>}
              </p>
            )}
            {notice && (
              <p
                role={notice.kind === "error" ? "alert" : "status"}
                className={"mt-3 whitespace-pre-wrap break-words rounded-in px-3 py-2 text-sm " + (notice.kind === "error" ? "bg-crit/10 text-crit" : "bg-s2 text-ink")}
              >
                {notice.text}
                {notice.line && (
                  <button className="lnk ml-1" onClick={() => goToLine(notice.line!)}>Show line {notice.line}</button>
                )}
                {notice.link && (
                  <a href={notice.link.href} target="_blank" rel="noreferrer" className="lnk mt-2 block font-medium">{notice.link.label}</a>
                )}
              </p>
            )}
            <div className="mt-4 grid gap-2">
              <button disabled={busy} onClick={() => publish("publish")} className="btn btn-acc justify-center disabled:opacity-50">
                {live ? "Update live post" : "Publish"}
              </button>
              <button disabled={busy} onClick={save} className="btn btn-ln justify-center disabled:opacity-50">
                {live ? "Save without publishing" : "Save draft"} <span className="id text-muted">{saveKey}</span>
              </button>
              {opened && (
                <a href={`/blog/${opened}`} target="_blank" rel="noreferrer" className="btn justify-center text-muted hover:text-ink">
                  Open preview in new tab ↗
                </a>
              )}
            </div>
          </div>

          <div className="mod space-y-4 p-5">
            <label className="block">
              <span className="mod-t">URL</span>
              <span className="mt-2 flex items-center rounded-ctl border border-line bg-surface focus-within:border-ink">
                <span className="id pl-3 text-muted">/blog/</span>
                <input
                  value={slug}
                  disabled={slugLocked}
                  onChange={(e) => {
                    setSlug(slugify(e.target.value) + (e.target.value.endsWith("-") ? "-" : ""));
                    setSlugTouched(true);
                    setDirty(true);
                  }}
                  onBlur={() => setSlug((s) => slugify(s))}
                  className="id min-w-0 flex-1 bg-transparent py-2 pr-3 text-ink outline-none disabled:text-muted"
                />
              </span>
              {slugLocked && <span className="mt-1 block text-sm text-muted">Fixed once published, so links keep working.</span>}
            </label>

            <label className="block">
              <span className="mod-t">Date</span>
              <input type="date" value={meta.date} onChange={(e) => set("date", e.target.value)} className="mt-2 w-full rounded-ctl border border-line bg-surface px-3 py-2 outline-none focus:border-ink" />
            </label>

            <label className="block">
              <span className="mod-t">Topic</span>
              <input
                list="blog-tags"
                value={meta.tag ?? ""}
                placeholder="e.g. Framework"
                onChange={(e) => set("tag", e.target.value || undefined)}
                className="mt-2 w-full rounded-ctl border border-line bg-surface px-3 py-2 outline-none focus:border-ink"
              />
              <datalist id="blog-tags">{tags.map((t) => <option key={t} value={t} />)}</datalist>
            </label>
          </div>

          <div className="mod p-5">
            <span className="mod-t">Cover image</span>
            {meta.image ? (
              <div className="mt-3">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={meta.image} alt="" className="aspect-[16/9] w-full rounded-in bg-s2 object-cover" />
                <label className="mt-3 block">
                  <span className="text-sm text-muted">Alt text</span>
                  <input
                    value={meta.imageAlt ?? ""}
                    placeholder="What the image shows"
                    onChange={(e) => set("imageAlt", e.target.value)}
                    className="mt-1 w-full rounded-ctl border border-line bg-surface px-3 py-2 outline-none focus:border-ink"
                  />
                </label>
                <div className="mt-3 flex gap-4 text-sm">
                  <button className="lnk" onClick={() => pick("image/*", async ([f]) => { const url = await upload(f); if (url) set("image", url); })}>Replace</button>
                  <button className="lnk text-muted" onClick={() => { set("image", undefined); set("imageAlt", undefined); }}>Remove</button>
                </div>
              </div>
            ) : (
              <button
                onClick={() => pick("image/*", async ([f]) => { const url = await upload(f); if (url) set("image", url); })}
                className="mt-3 flex aspect-[16/9] w-full items-center justify-center rounded-in border border-dashed border-line text-sm text-muted hover:border-ink hover:text-ink"
              >
                Upload cover image
              </button>
            )}
            <p className="mt-3 text-sm text-muted">Shown at the top of the post and in link previews.</p>
          </div>

          <div className="flex flex-wrap gap-x-5 gap-y-2 px-1 text-sm">
            {live && (
              <button disabled={busy} onClick={() => publish("unpublish")} className="lnk text-muted disabled:opacity-50">Unpublish</button>
            )}
            <button disabled={busy} onClick={remove} className="lnk text-crit disabled:opacity-50">Delete post</button>
          </div>
        </div>
      </aside>
    </div>
  );
}
