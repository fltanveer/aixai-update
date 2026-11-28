import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { isAdminEnabled } from "@/lib/admin/posts";

export const metadata: Metadata = { title: "Blog editor", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

/** The blog editor only exists under `npm run admin`. Everywhere else, including production, /admin is a 404. */
export default function AdminLayout({ children }: { children: React.ReactNode }) {
  if (!isAdminEnabled()) notFound();
  return <div className="mx-auto max-w-page px-5 pb-24 pt-10 md:px-8 md:pt-14">{children}</div>;
}
