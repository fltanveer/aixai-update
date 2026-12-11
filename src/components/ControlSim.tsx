"use client";

import { useEffect, useRef, useState } from "react";

/** The data center control loop simulator, framed. The page inside reports its height so the frame fits without scrolling. */
export default function ControlSim({ src, title }: { src: string; title: string }) {
  const ref = useRef<HTMLIFrameElement>(null);
  const [height, setHeight] = useState(1000);
  useEffect(() => {
    const on = (e: MessageEvent) => {
      const h = e.data?.ctlSimHeight;
      if (typeof h === "number" && h > 0 && e.source === ref.current?.contentWindow) setHeight(h);
    };
    addEventListener("message", on);
    return () => removeEventListener("message", on);
  }, []);
  return <iframe ref={ref} src={src} title={title} loading="lazy" style={{ display: "block", width: "100%", height, border: 0 }} />;
}
