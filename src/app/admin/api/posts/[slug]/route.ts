import { adminRoute } from "@/lib/admin/guard";
import { deletePost, publishPost, savePost, type EditablePost } from "@/lib/admin/posts";

type Ctx = { params: Promise<{ slug: string }> };
type Body = EditablePost & { action?: "save" | "publish" | "unpublish" };

/** Save (local only), publish, or unpublish. `slug` in the URL is the slug the post had when the editor opened it ("new" for a new post). */
export const PUT = adminRoute<Ctx>(async (req, { params }) => {
  const { slug: opened } = await params;
  const { action = "save", ...post } = (await req.json()) as Body;
  const input = { ...post, previousSlug: opened === "new" ? undefined : opened };
  if (action === "save") return Response.json({ slug: await savePost(input) });
  return Response.json(await publishPost(input, action === "unpublish"));
});

export const DELETE = adminRoute<Ctx>(async (_req, { params }) => {
  return Response.json(await deletePost((await params).slug));
});
