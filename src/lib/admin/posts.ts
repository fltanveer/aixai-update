import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { compile } from "@mdx-js/mdx";
import remarkGfm from "remark-gfm";
import type { PostMeta } from "@/lib/blog";
import { slugify } from "@/lib/slug";

/*
 * Server side of the local blog editor (/admin). It reads and writes the .mdx files in
 * src/content/blog, stores uploaded images under public/assets/img/blog, and publishes by
 * committing one post (plus the images it uses) and pushing, which makes Vercel redeploy.
 *
 * Everything here only runs under `npm run admin`; see isAdminEnabled().
 */

const run = promisify(execFile);
const ROOT = process.cwd();
const POSTS_DIR = path.join(ROOT, "src", "content", "blog");
const IMG_DIR = path.join(ROOT, "public", "assets", "img", "blog");
const IMG_URL = "/assets/img/blog";

export const RESERVED_SLUGS = new Set(["new", "rss.xml"]);
export const IMAGE_TYPES: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  "image/avif": "avif",
  "image/gif": "gif",
  "image/svg+xml": "svg",
};
export const MAX_IMAGE_BYTES = 15 * 1024 * 1024;

export type Status = "draft" | "published" | "changed" | "unpublished";
export type EditablePost = { slug: string; meta: PostMeta; body: string };
export type PostSummary = { slug: string; title: string; date: string; tag?: string; draft: boolean; status: Status };

/** The editor exists only on a dev server started with `npm run admin` (bound to 127.0.0.1). */
export const isAdminEnabled = () => process.env.NODE_ENV === "development" && process.env.BLOG_ADMIN === "1";

export class AdminError extends Error {
  constructor(message: string, public status = 400, public detail?: unknown) {
    super(message);
  }
}

export function assertSlug(slug: string) {
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) throw new AdminError("The URL slug can only use lowercase letters, numbers and single hyphens.");
  if (RESERVED_SLUGS.has(slug)) throw new AdminError(`"${slug}" is reserved. Choose another slug.`);
}

const postFile = (slug: string) => path.join(POSTS_DIR, `${slug}.mdx`);
const rel = (abs: string) => path.relative(ROOT, abs);
const exists = (p: string) => fs.access(p).then(() => true, () => false);

/* ---------- reading and writing .mdx ---------- */

const META_RE = /^\s*export const metadata = (\{[\s\S]*?\n\});\s*/;

function parse(slug: string, raw: string): EditablePost {
  const m = raw.match(META_RE);
  if (!m) return { slug, meta: { title: slug, description: "", date: today() }, body: raw };
  // The metadata block is a plain object literal written by hand or by this editor; evaluate it as such.
  const meta = new Function(`return (${m[1]});`)() as PostMeta;
  return { slug, meta, body: raw.slice(m[0].length).replace(/^\n+/, "") };
}

function serialize({ meta, body }: Pick<EditablePost, "meta" | "body">): string {
  const fields: [keyof PostMeta, unknown][] = [
    ["title", meta.title],
    ["description", meta.description],
    ["date", meta.date],
    ["tag", meta.tag],
    ["image", meta.image],
    ["imageAlt", meta.image ? meta.imageAlt : undefined],
    ["draft", meta.draft ? true : undefined],
  ];
  const lines = fields
    .filter(([, v]) => v !== undefined && v !== "")
    .map(([k, v]) => `  ${k}: ${JSON.stringify(v)},`);
  return `export const metadata = {\n${lines.join("\n")}\n};\n\n${body.trim()}\n`;
}

export const today = () => new Date().toLocaleDateString("en-CA"); // YYYY-MM-DD, local time

export async function readPost(slug: string): Promise<EditablePost | null> {
  assertSlug(slug);
  try {
    return parse(slug, await fs.readFile(postFile(slug), "utf8"));
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw e;
  }
}

export async function listPosts(): Promise<PostSummary[]> {
  const files = (await fs.readdir(POSTS_DIR).catch(() => [] as string[])).filter((f) => f.endsWith(".mdx"));
  const states = await gitStates();
  const posts = await Promise.all(
    files.map(async (f) => {
      const slug = f.replace(/\.mdx$/, "");
      const { meta } = parse(slug, await fs.readFile(path.join(POSTS_DIR, f), "utf8"));
      return { slug, title: meta.title, date: meta.date, tag: meta.tag, draft: !!meta.draft, status: statusOf(!!meta.draft, states.get(f)) };
    }),
  );
  return posts.sort((a, b) => b.date.localeCompare(a.date));
}

export async function listTags(): Promise<string[]> {
  const posts = await listPosts();
  return [...new Set(posts.map((p) => p.tag).filter((t): t is string => !!t))].sort();
}

function validateMeta(meta: PostMeta) {
  if (!meta.title?.trim()) throw new AdminError("Add a title.");
  if (!meta.description?.trim()) throw new AdminError("Add a description. It is shown in search results and link previews.");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(meta.date ?? "")) throw new AdminError("The date must be YYYY-MM-DD.");
  if (meta.image && !meta.image.startsWith("/")) throw new AdminError("The cover image must be an uploaded image or a path starting with /.");
}

/** Compiles the body as MDX so a stray "<" or "{" is caught here, not by a broken page or a failed Vercel build. */
async function validateBody(source: string) {
  try {
    await compile(source, { remarkPlugins: [remarkGfm] });
  } catch (e) {
    const err = e as { reason?: string; message: string; line?: number; column?: number; place?: { line?: number; column?: number; start?: { line: number; column: number } } };
    const place = err.place && "start" in err.place ? err.place.start : err.place;
    const metaLines = source.split("\n").findIndex((l) => l === "};") + 2; // report lines relative to the body
    const line = place?.line ?? err.line;
    const bodyLine = line ? Math.max(1, line - metaLines) : undefined;
    throw new AdminError(
      `The post body is not valid MDX${bodyLine ? ` (line ${bodyLine})` : ""}: ${err.reason ?? err.message}. ` +
        "Write < as &lt; and { as \\{ when they are meant as text.",
      422,
      { line: bodyLine },
    );
  }
}

/** Writes the post, renaming the file when the slug changed. Returns the slug it was saved under. */
export async function savePost(input: EditablePost & { previousSlug?: string }): Promise<string> {
  const slug = input.slug.trim();
  assertSlug(slug);
  validateMeta(input.meta);
  const source = serialize(input);
  await validateBody(source);

  const prev = input.previousSlug && input.previousSlug !== slug ? input.previousSlug : undefined;
  if (prev) {
    assertSlug(prev);
    if (await exists(postFile(slug))) throw new AdminError(`A post with the slug "${slug}" already exists.`, 409);
    if (await isTracked(postFile(prev))) throw new AdminError("This post is already on the site, so its URL cannot change. Keep the old slug.", 409);
  } else if (!input.previousSlug && (await exists(postFile(slug)))) {
    throw new AdminError(`A post with the slug "${slug}" already exists.`, 409);
  }

  await fs.mkdir(POSTS_DIR, { recursive: true });
  await fs.writeFile(postFile(slug), source, "utf8");
  if (prev) await fs.rm(postFile(prev), { force: true });
  return slug;
}

/* ---------- images ---------- */

export async function saveImage(file: File, slug: string): Promise<{ url: string }> {
  const ext = IMAGE_TYPES[file.type];
  if (!ext) throw new AdminError("Upload a PNG, JPEG, WebP, AVIF, GIF or SVG image.", 415);
  if (file.size > MAX_IMAGE_BYTES) throw new AdminError("Images must be under 15 MB.", 413);
  const folder = /^[a-z0-9-]+$/.test(slug) ? slug : "unsorted";
  const base = slugify(file.name.replace(/\.[^.]+$/, "")) || "image";
  const dir = path.join(IMG_DIR, folder);
  await fs.mkdir(dir, { recursive: true });
  let name = `${base}.${ext}`;
  for (let i = 2; await exists(path.join(dir, name)); i++) name = `${base}-${i}.${ext}`;
  await fs.writeFile(path.join(dir, name), Buffer.from(await file.arrayBuffer()));
  return { url: `${IMG_URL}/${folder}/${name}` };
}

/** Local image files the post refers to, so publishing commits them with the post. */
async function referencedImages(source: string): Promise<string[]> {
  const urls = new Set([...source.matchAll(/["'(](\/assets\/img\/[^"')\s]+)/g)].map((m) => m[1]));
  const files = [...urls].map((u) => path.join(ROOT, "public", decodeURI(u)));
  const found = await Promise.all(files.map(async (f) => (f.startsWith(path.join(ROOT, "public")) && (await exists(f)) ? f : null)));
  return found.filter((f): f is string => !!f);
}

/* ---------- git ---------- */

const git = async (...args: string[]) => (await run("git", args, { cwd: ROOT, maxBuffer: 8 * 1024 * 1024 })).stdout.trim();

async function gitStates(): Promise<Map<string, string>> {
  const out = await git("status", "--porcelain", "--untracked-files=all", "--", rel(POSTS_DIR)).catch(() => "");
  const map = new Map<string, string>();
  for (const line of out.split("\n").filter(Boolean)) map.set(path.basename(line.slice(3)), line.slice(0, 2));
  return map;
}

function statusOf(draft: boolean, code: string | undefined): Status {
  if (code === "??" || code === "A ") return draft ? "draft" : "unpublished";
  if (code) return "changed";
  return draft ? "draft" : "published";
}

async function isTracked(file: string) {
  return git("ls-files", "--error-unmatch", "--", rel(file)).then(() => true, () => false);
}

export type PublishResult = { slug: string; committed: boolean; pushed: boolean; branch: string; message: string; pushError?: string };

/** Commits only the given paths (never other work in progress) and pushes the current branch. */
async function commitAndPush(paths: string[], message: string, slug: string): Promise<PublishResult> {
  const branch = await git("rev-parse", "--abbrev-ref", "HEAD");
  const existing: string[] = [];
  for (const p of paths) if ((await exists(p)) || (await isTracked(p))) existing.push(rel(p));
  await git("add", "-A", "--", ...existing);
  const staged = await git("diff", "--cached", "--name-only", "--", ...existing);
  let committed = false;
  if (staged) {
    await git("commit", "-m", message, "--only", "--", ...existing);
    committed = true;
  }
  try {
    const upstream = await git("rev-parse", "--abbrev-ref", "--symbolic-full-name", "@{u}").catch(() => "");
    if (upstream) await git("push");
    else await git("push", "-u", "origin", "HEAD");
    return { slug, committed, pushed: true, branch, message };
  } catch (e) {
    const err = e as { stderr?: string; message: string };
    return { slug, committed, pushed: false, branch, message, pushError: (err.stderr || err.message).trim() };
  }
}

/** Saves the post as live (or as a draft, for unpublish), then commits and pushes it with its images. */
export async function publishPost(input: EditablePost & { previousSlug?: string }, unpublish = false): Promise<PublishResult> {
  const post = { ...input, meta: { ...input.meta, draft: unpublish ? true : undefined } };
  const slug = await savePost(post);
  const file = postFile(slug);
  const source = await fs.readFile(file, "utf8");
  const paths = [file, ...(await referencedImages(source))];
  if (input.previousSlug && input.previousSlug !== slug) paths.push(postFile(input.previousSlug));
  const verb = unpublish ? "Unpublish" : (await isTracked(file)) ? "Update" : "Publish";
  return commitAndPush(paths, `Blog: ${verb.toLowerCase()} "${input.meta.title.trim()}"`, slug);
}

/** Deletes the post. If it was ever committed, the removal is committed and pushed so it leaves the site too. */
export async function deletePost(slug: string): Promise<PublishResult | { slug: string; removedLocally: true }> {
  assertSlug(slug);
  const file = postFile(slug);
  if (!(await exists(file))) throw new AdminError("Post not found.", 404);
  const tracked = await isTracked(file);
  const { meta } = parse(slug, await fs.readFile(file, "utf8"));
  await fs.rm(file);
  if (!tracked) return { slug, removedLocally: true };
  return commitAndPush([file], `Blog: delete "${meta.title}"`, slug);
}
