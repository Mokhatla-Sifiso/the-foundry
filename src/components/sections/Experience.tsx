import { Reveal } from "@/components/primitives/Reveal";
import { XP } from "@/lib/constants";
export function Experience(): React.ReactElement {
  return (
    <section id="experience" className="sec">
      <div className="wrap">
        <Reveal as="span" className="eyebrow">
          Experience
        </Reveal>
        <Reveal delay={0.05}>
          <h2 className="xp-h">
            Five years building <span className="em">at scale.</span>
          </h2>
        </Reveal>

        <div className="xp-list">
          {XP.map((row, i) => (
            <Reveal key={`${row.role}-${i}`} className="xp-row" delay={i * 0.04}>
              <div className="role">{row.role}</div>
              <div className="org">{row.org}</div>
              <div className="when">
                {row.now ? <span className="now">● </span> : null}
                {row.when}
              </div>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}
