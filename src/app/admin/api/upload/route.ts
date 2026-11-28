import { adminRoute } from "@/lib/admin/guard";
import { AdminError, saveImage } from "@/lib/admin/posts";

/** multipart/form-data: `file` (the image) and `slug` (the post it belongs to, used as the folder name). */
export const POST = adminRoute(async (req) => {
  const form = await req.formData();
  const file = form.get("file");
  if (!(file instanceof File)) throw new AdminError("No image was sent.");
  return Response.json(await saveImage(file, String(form.get("slug") ?? "")));
});
