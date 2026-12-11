import { notFound } from "next/navigation";
import Editor from "@/components/admin/Editor";
import { listPosts, listTags, readPost, today, type EditablePost } from "@/lib/admin/posts";

type Props = { params: Promise<{ slug: string }> };

export default async function EditPage({ params }: Props) {
  const { slug } = await params;
  const isNew = slug === "new";
  let post: EditablePost | null;
  try {
    post = isNew ? { slug: "", meta: { title: "", description: "", date: today(), draft: true }, body: "" } : await readPost(slug);
  } catch {
    post = null;
  }
  if (!post) notFound();
  const summary = isNew ? undefined : (await listPosts()).find((p) => p.slug === slug);
  return (
    <Editor
      key={slug}
      initial={post}
      isNew={isNew}
      status={summary?.status ?? "draft"}
      onSite={summary?.onSite ?? false}
      reviewUrl={summary?.reviewUrl}
      tags={await listTags()}
    />
  );
}
