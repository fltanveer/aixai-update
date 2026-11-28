import { AdminError, isAdminEnabled } from "@/lib/admin/posts";

const LOCAL_HOSTS = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/;

/**
 * Wraps an admin route handler. Requests are refused unless:
 * - the server was started with `npm run admin` (never in production or plain `npm run dev`),
 * - the Host is localhost (blocks DNS-rebinding pages from reaching the API),
 * - the request carries the editor's X-Blog-Admin header (a cross-site page cannot send it without a CORS preflight, which is never granted).
 */
export function adminRoute<C>(handler: (req: Request, ctx: C) => Promise<Response>) {
  return async (req: Request, ctx: C): Promise<Response> => {
    if (!isAdminEnabled()) return new Response("Not found", { status: 404 });
    if (!LOCAL_HOSTS.test(req.headers.get("host") ?? "") || req.headers.get("x-blog-admin") !== "1") {
      return Response.json({ error: "Forbidden" }, { status: 403 });
    }
    try {
      return await handler(req, ctx);
    } catch (e) {
      if (e instanceof AdminError) return Response.json({ error: e.message, detail: e.detail }, { status: e.status });
      console.error("[blog admin]", e);
      return Response.json({ error: (e as Error).message || "Something went wrong." }, { status: 500 });
    }
  };
}
