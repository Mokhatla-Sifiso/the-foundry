"use client";
import { useEffect, useRef, type RefObject } from "react";
import { mountAirSand } from "./air-mount";
import styles from "./HeroAir.module.css";

interface HeroAirProps {
  shield?: RefObject<HTMLElement | null>;
}

export function HeroAir({ shield }: HeroAirProps): React.ReactElement {
  const far = useRef<HTMLCanvasElement>(null);
  const near = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (!far.current || !near.current) return;
    return mountAirSand({
      far: far.current,
      near: near.current,
      readyClass: styles.ready,
      shield: shield?.current ?? null,
    });
  }, [shield]);

  return (
    <>
      <canvas ref={far} className={`${styles.air} ${styles.far}`} aria-hidden="true" />
      <canvas ref={near} className={`${styles.air} ${styles.near}`} aria-hidden="true" />
    </>
  );
}
