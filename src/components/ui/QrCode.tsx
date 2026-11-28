"use client";

import { useEffect, useState } from "react";
import { toString as qrToString } from "qrcode";

export function QrCode({
  value,
  size = 132,
  className = "",
  label,
}: {
  value: string;
  size?: number;
  className?: string;
  label?: string;
}) {
  const [svg, setSvg] = useState("");

  useEffect(() => {
    let alive = true;
    qrToString(value, {
      type: "svg",
      margin: 0,
      errorCorrectionLevel: "M",
      color: { dark: "#0b1220", light: "#ffffff" },
    })
      .then((result) => {
        if (alive) setSvg(result);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [value]);

  return (
    <div
      className={`overflow-hidden rounded-2xl bg-white p-2 shadow-[0_0_0_1px_rgba(11,18,32,0.08)] [&>svg]:h-full [&>svg]:w-full ${className}`}
      style={{ width: size, height: size }}
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  );
}
