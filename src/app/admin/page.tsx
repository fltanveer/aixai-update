import Link from "next/link";
import { listPosts, type Status } from "@/lib/admin/posts";
import { formatDate } from "@/lib/format";

const STATUS: Record<Status, { label: string; dot: string; hint: string }> = {
  published: { label: "Published", dot: "!bg-ok", hint: "Live on the site" },
  review: { label: "In review", dot: "!bg-edge", hint: "Sent. It goes live once the site administrator approves it." },
  changed: { label: "Unpublished changes", dot: "!bg-acc", hint: "Edited since it was published. Publish again to update the site." },
  unpublished: { label: "Not published", dot: "!bg-line", hint: "Ready, but not sent. Publish to put it on the site." },
  draft: { label: "Draft", dot: "!bg-line", hint: "Only on this computer" },
};

export default async function AdminPage() {
  const posts = await listPosts({ refresh: true });
  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-6">
        <div>
          <p className="mod-t">Blog editor</p>
          <h1 className="d h2 mt-3">Posts</h1>
        </div>
        <Link href="/admin/new" className="btn btn-acc">New post</Link>
      </div>

      {posts.length === 0 ? (
        <div className="mod mt-10 px-6 py-12 text-center">
          <p className="text-muted">No posts yet.</p>
          <Link href="/admin/new" className="btn btn-ln mt-5">Write the first one</Link>
        </div>
      ) : (
        <ul className="mod mt-10 divide-y divide-line overflow-hidden">
          {posts.map((p) => {
            const s = STATUS[p.status];
            return (
              <li key={p.slug}>
                <Link href={`/admin/${p.slug}`} className="grid gap-x-6 gap-y-1 px-6 py-5 transition-colors hover:bg-s2 md:grid-cols-[1fr_auto_auto] md:items-center">
                  <span className="min-w-0">
                    <span className="d block truncate text-lg">{p.title}</span>
                    <span className="id mt-1 block truncate text-muted">/blog/{p.slug}</span>
                  </span>
                  <span className="text-sm text-muted md:text-right">
                    {p.tag && <>{p.tag} · </>}
                    <time dateTime={p.date}>{formatDate(p.date)}</time>
                  </span>
                  <span className="st md:w-52 md:justify-end" title={s.hint}>
                    <i className={s.dot} aria-hidden="true" />
                    {s.label}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}

      <p className="mt-6 max-w-[64ch] text-sm text-muted">
        Drafts stay on this computer. Publish sends the post and its images to GitHub. If you can publish directly, the site
        updates a minute or two later; otherwise the post goes to the site administrator for review and goes live once they approve it.
      </p>
    </>
  );
}
