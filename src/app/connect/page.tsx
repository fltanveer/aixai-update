import Content from "@/app/_pages/connect.generated";
import JsonLd from "@/components/JsonLd";
import { pageLd, pageMeta } from "@/lib/seo";
import { SITE_URL } from "@/lib/site";

export const metadata = pageMeta("/connect");

export default function Page() {
  return (
    <>
      <JsonLd data={pageLd("/connect", SITE_URL)} />
      <Content />
    </>
  );
}
