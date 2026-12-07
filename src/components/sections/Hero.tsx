"use client";
import { EASE } from "@/components/primitives/Reveal";
import { HeroAir } from "@/components/sections/hero-name/HeroAir";
import { MarbleName } from "@/components/sections/hero-name/MarbleName";
import { CrackLight } from "@/components/sections/hero-statue/CrackLight";
import { HERO_STATUE, SITE } from "@/lib/constants";
import { motion, useScroll, useTransform } from "framer-motion";
import Image from "next/image";
import { useRef } from "react";

const STATUE_SIZES = "(max-aspect-ratio: 1/1) 125vw, 42vw";

export function Hero(): React.ReactElement {
  const ref = useRef<HTMLElement>(null);
  const statue = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({
    target: ref,
    offset: ["start start", "end start"],
  });
  const yStatue = useTransform(scrollYProgress, [0, 1], [0, -40]);
  const yMark = useTransform(scrollYProgress, [0, 1], [0, 80]);
  const cueFade = useTransform(scrollYProgress, [0, 0.7], [1, 0]);

  return (
    <section id="top" className="hero" ref={ref}>
      <HeroAir shield={statue} />
      <div className="hero-inner">
        <motion.div
          className="hero-mark"
          initial={{ opacity: 0, scale: 1.04 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 1.1, ease: EASE }}
          style={{ y: yMark }}
        >
          <MarbleName text="mzwakhe" />
        </motion.div>

        <motion.div
          className="hero-statue"
          initial={{ opacity: 0, y: 60 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 1, ease: EASE, delay: 0.15 }}
          style={{ y: yStatue }}
        >
          <div className="hero-statue-art" ref={statue}>
            <Image
              src={HERO_STATUE.src}
              alt={`Portrait of ${SITE.name}`}
              fill
              priority
              sizes={STATUE_SIZES}
            />
            <CrackLight sizes={STATUE_SIZES} />
          </div>
        </motion.div>

        <div className="hero-col">
          <motion.h1
            className="hero-label"
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.9, ease: EASE, delay: 0.35 }}
          >
            Turning ideas into <span className="em">digital realities.</span>
          </motion.h1>

          <motion.div
            className="hero-label scroll-cue"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: 0.8, duration: 0.6 }}
            style={{ opacity: cueFade }}
          >
            Scroll
            <svg className="scroll-cue-arrow" viewBox="0 0 12 16" aria-hidden="true">
              <path d="M6 1.5v13M1.5 10 6 14.5 10.5 10" />
            </svg>
          </motion.div>
        </div>
      </div>
    </section>
  );
}
