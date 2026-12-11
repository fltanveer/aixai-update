import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { compile } from "@mdx-js/mdx";
import remarkGfm from "remark-gfm";
import type { PostMeta } from "@/lib/blog";
import { slugify } from "@/lib/slug";

/*
 * Server side of the local blog editor (/admin). It reads and writes the .mdx files in
 * src/content/blog and stores uploaded images under public/assets/img/blog.
 *
 * Publishing builds one commit with the post (and the images it uses) on top of origin/main,
 * in a temporary index, so the writer's own checkout is never committed to or moved. The commit
 * is pushed to main when the writer may push there (the site goes live via Vercel); otherwise to
 * a review branch, blog/<slug>, for the site owner to merge from a pull request.
 *
 * Everything here only runs under `npm run admin`; see isAdminEnabled().
 */

const run = promisify(execFile);
const ROOT = process.cwd();
const POSTS_DIR = path.join(ROOT, "src", "content", "blog");
const IMG_DIR = path.join(ROOT, "public", "assets", "img", "blog");
const IMG_URL = "/assets/img/blog";
const STATE_FILE = path.join(ROOT, ".blog-admin", "state.json");
const BASE = "main";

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

/**
 * draft: not on the site and marked draft · unpublished: ready but never sent · review: sent, waiting for the owner to merge
 * published: the site has exactly this version · changed: on the site, with local edits not sent yet
 */
export type Status = "draft" | "unpublished" | "review" | "published" | "changed";
export type EditablePost = { slug: string; meta: PostMeta; body: string };
export type PostSummary = { slug: string; title: string; date: string; tag?: string; draft: boolean; status: Status; onSite: boolean; reviewUrl?: string };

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
/** Repository path with forward slashes, as git wants it on every OS. */
const rel = (abs: string) => path.relative(ROOT, abs).split(path.sep).join("/");
const exists = (p: string) => fs.access(p).then(() => true, () => false);

/* ---------- reading and writing .mdx ---------- */

const META_RE = /^\s*export const metadata = (\{[\s\S]*?\n\});\s*/;

function parse(slug: string, raw: string): EditablePost {
  const m = raw.match(META_RE);
  if (!m) return { slug, meta: { title: slug, description: "", date: today() }, body: raw };
  // The metadata block is a plain object literal written by hand or by this editor; evaluate it as such.
  const meta = new Function(`return (${m[1]});`)() as PostMeta;
  return { slug, meta, body: raw.slice(m[0].length).replace(/^(\r?\n)+/, "") };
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
  return `export const metadata = {\n${lines.join("\n")}\n};\n\n${body.replace(/\r\n/g, "\n").trim()}\n`;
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

/** `refresh` first fetches main from GitHub (a few seconds at most), so posts merged since show as published. */
export async function listPosts({ refresh = false } = {}): Promise<PostSummary[]> {
  if (refresh) await run("git", ["fetch", "--quiet", "origin", BASE], { cwd: ROOT, timeout: 8000 }).catch(() => {});
  const files = (await fs.readdir(POSTS_DIR).catch(() => [] as string[])).filter((f) => f.endsWith(".mdx"));
  const [site, local, state] = await Promise.all([siteBlobs(), localBlobs(files.map((f) => path.join(POSTS_DIR, f))), readState()]);
  const posts = await Promise.all(
    files.map(async (f, i) => {
      const slug = f.replace(/\.mdx$/, "");
      const { meta } = parse(slug, await fs.readFile(path.join(POSTS_DIR, f), "utf8"));
      const onSite = site.get(f);
      const mine = local[i];
      const sent = state[slug];
      let status: Status;
      if (onSite && onSite === mine) status = meta.draft ? "draft" : "published";
      else if (sent && sent.blob === mine) status = "review";
      else if (onSite) status = "changed";
      else status = meta.draft ? "draft" : "unpublished";
      return { slug, title: meta.title, date: meta.date, tag: meta.tag, draft: !!meta.draft, status, onSite: !!onSite, reviewUrl: status === "review" ? sent?.url : undefined };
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
    if ((await siteBlobs()).has(`${prev}.mdx`)) throw new AdminError("This post is already on the site, so its URL cannot change. Keep the old slug.", 409);
  } else if (!input.previousSlug && (await exists(postFile(slug)))) {
    throw new AdminError(`A post with the slug "${slug}" already exists.`, 409);
  }

  await fs.mkdir(POSTS_DIR, { recursive: true });
  await fs.writeFile(postFile(slug), source, "utf8");
  if (prev) {
    await fs.rm(postFile(prev), { force: true });
    await forget(prev);
  }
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

/** Local image files the post refers to, so publishing sends them with the post. */
async function referencedImages(source: string): Promise<string[]> {
  const publicDir = path.join(ROOT, "public");
  const urls = new Set([...source.matchAll(/["'(](\/assets\/img\/[^"')\s]+)/g)].map((m) => m[1]));
  const files = [...urls].map((u) => path.join(publicDir, decodeURI(u)));
  const found = await Promise.all(files.map(async (f) => (f.startsWith(publicDir + path.sep) && (await exists(f)) ? f : null)));
  return found.filter((f): f is string => !!f);
}

/* ---------- git ---------- */

type GitError = { stderr?: string; message: string };
const git = async (args: string[], env?: NodeJS.ProcessEnv) =>
  (await run("git", args, { cwd: ROOT, env: env ?? process.env, maxBuffer: 16 * 1024 * 1024 })).stdout.trim();
const errText = (e: unknown) => ((e as GitError).stderr || (e as GitError).message || "").trim();

/** Blob ids of the posts as they are on the live site (the last fetched origin/main). */
async function siteBlobs(): Promise<Map<string, string>> {
  const out = await git(["ls-tree", `origin/${BASE}`, "--", `${rel(POSTS_DIR)}/`]).catch(() => "");
  const map = new Map<string, string>();
  for (const line of out.split("\n").filter(Boolean)) {
    const [info, p] = line.split("\t");
    map.set(path.posix.basename(p), info.split(" ")[2]);
  }
  return map;
}

/** Blob ids of local files, computed the way git would store them (line endings normalised). */
async function localBlobs(files: string[]): Promise<string[]> {
  if (!files.length) return [];
  const out = await git(["hash-object", "--", ...files.map(rel)]).catch(() => "");
  return out ? out.split("\n") : files.map(() => "");
}

type Sent = { blob: string; branch: string; url: string; at: string };
async function readState(): Promise<Record<string, Sent>> {
  return JSON.parse(await fs.readFile(STATE_FILE, "utf8").catch(() => "{}"));
}
async function writeState(state: Record<string, Sent>) {
  await fs.mkdir(path.dirname(STATE_FILE), { recursive: true });
  await fs.writeFile(STATE_FILE, JSON.stringify(state, null, 2));
}
async function forget(slug: string) {
  const state = await readState();
  if (state[slug]) {
    delete state[slug];
    await writeState(state);
  }
}

/** https://github.com/<owner>/<repo> from the origin remote, for the pull-request link. */
async function repoUrl(): Promise<string | null> {
  const url = await git(["config", "--get", "remote.origin.url"]).catch(() => "");
  const m = url.match(/github\.com[:/]([^/]+)\/(.+?)(?:\.git)?$/);
  return m ? `https://github.com/${m[1]}/${m[2]}` : null;
}

export type PublishResult = {
  slug: string;
  /** live: pushed to main, Vercel deploys it · review: pushed to a branch, waiting for the owner · none: the site already matches */
  mode: "live" | "review" | "none";
  branch?: string;
  reviewUrl?: string;
  message: string;
};

async function fetchSite() {
  try {
    await git(["fetch", "--quiet", "origin", BASE]);
  } catch (e) {
    throw new AdminError(`Could not reach GitHub, so nothing was sent. Check the internet connection and try again.\n\n${errText(e)}`, 502);
  }
}

/**
 * Builds one commit on top of origin/main that adds/updates `files` and removes `removals`, and pushes it:
 * to main if allowed, otherwise to blog/<slug> for review. The local checkout and branch are not touched.
 */
async function send(slug: string, message: string, files: string[], removals: string[] = []): Promise<PublishResult> {
  await fetchSite();
  const base = await git(["rev-parse", `origin/${BASE}`]);
  const index = path.join(os.tmpdir(), `blog-admin-${process.pid}-${Date.now()}.index`);
  const env = { ...process.env, GIT_INDEX_FILE: index };
  let commit: string;
  try {
    await git(["read-tree", base], env);
    for (const f of files) {
      const blob = await git(["hash-object", "-w", "--", rel(f)]);
      await git(["update-index", "--add", "--cacheinfo", `100644,${blob},${rel(f)}`], env);
    }
    for (const f of removals) await git(["update-index", "--force-remove", "--", rel(f)], env);
    const tree = await git(["write-tree"], env);
    if (tree === (await git(["rev-parse", `${base}^{tree}`]))) return { slug, mode: "none", message };
    try {
      commit = await git(["commit-tree", tree, "-p", base, "-m", message]);
    } catch (e) {
      if (/tell me who you are|user\.email|user\.name/i.test(errText(e)))
        throw new AdminError('Git does not know your name and email yet. Run these two commands once, then try again:\n\ngit config --global user.name "Your Name"\ngit config --global user.email "you@example.com"', 400);
      throw e;
    }
  } finally {
    await fs.rm(index, { force: true });
  }

  try {
    await git(["push", "--quiet", "origin", `${commit}:refs/heads/${BASE}`]);
    await forget(slug);
    return { slug, mode: "live", branch: BASE, message };
  } catch (mainError) {
    // Not allowed to push to main (protected branch): send it for review on its own branch instead.
    const branch = `blog/${slug}`;
    try {
      await git(["push", "--quiet", "--force", "origin", `${commit}:refs/heads/${branch}`]);
    } catch (e) {
      throw new AdminError(`GitHub refused the post, so nothing was sent.\n\n${errText(e) || errText(mainError)}`, 502);
    }
    const repo = await repoUrl();
    const reviewUrl = repo ? `${repo}/compare/${BASE}...${branch}?expand=1` : "";
    const post = files.find((f) => f.endsWith(".mdx"));
    if (post) {
      const [blob] = await localBlobs([post]);
      const state = await readState();
      state[slug] = { blob, branch, url: reviewUrl, at: new Date().toISOString() };
      await writeState(state);
    }
    return { slug, mode: "review", branch, reviewUrl, message };
  }
}

/** Saves the post as ready (or as a draft, for unpublish), then sends it with its images. */
export async function publishPost(input: EditablePost & { previousSlug?: string }, unpublish = false): Promise<PublishResult> {
  const post = { ...input, meta: { ...input.meta, draft: unpublish ? true : undefined } };
  const slug = await savePost(post);
  const file = postFile(slug);
  const source = await fs.readFile(file, "utf8");
  const verb = unpublish ? "unpublish" : (await siteBlobs()).has(`${slug}.mdx`) ? "update" : "publish";
  return send(slug, `Blog: ${verb} "${input.meta.title.trim()}"`, [file, ...(await referencedImages(source))]);
}

/** Deletes the post. If it is on the site, its removal is sent too (live, or for review). */
export async function deletePost(slug: string): Promise<PublishResult | { slug: string; removedLocally: true }> {
  assertSlug(slug);
  const file = postFile(slug);
  if (!(await exists(file))) throw new AdminError("Post not found.", 404);
  const { meta } = parse(slug, await fs.readFile(file, "utf8"));
  if (!(await siteBlobs()).has(`${slug}.mdx`)) {
    await fs.rm(file);
    await forget(slug);
    return { slug, removedLocally: true };
  }
  const result = await send(slug, `Blog: delete "${meta.title}"`, [], [file]);
  await fs.rm(file);
  await forget(slug);
  return result;
}
