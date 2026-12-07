"use client";
import { useEffect, useRef, useState } from "react";
import { mountMarbleName } from "./marble-mount";

interface MarbleNameProps {
  text: string;
}

export function MarbleName({ text }: MarbleNameProps): React.ReactElement {
  const root = useRef<HTMLSpanElement>(null);
  const label = useRef<HTMLSpanElement>(null);
  const baseline = useRef<HTMLSpanElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!root.current || !label.current || !baseline.current || !canvas.current) return;
    return mountMarbleName({
      root: root.current,
      label: label.current,
      baseline: baseline.current,
      canvas: canvas.current,
      text,
      onReady: setReady,
    });
  }, [text]);

  return (
    <span ref={root} className={`marble-name${ready ? " is-ready" : ""}`}>
      <span ref={label} className="marble-name-text">
        {text}
      </span>
      <span ref={baseline} className="marble-name-baseline" aria-hidden="true" />
      <canvas ref={canvas} className="marble-name-canvas" aria-hidden="true" />
    </span>
  );
}
