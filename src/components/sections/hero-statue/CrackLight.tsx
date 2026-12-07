import Image from "next/image";
import { HERO_STATUE } from "@/lib/constants";
import styles from "./CrackLight.module.css";

interface CrackLightProps {
  sizes: string;
}

export function CrackLight({ sizes }: CrackLightProps): React.ReactElement {
  return (
    <Image
      src={HERO_STATUE.light}
      alt=""
      aria-hidden="true"
      fill
      sizes={sizes}
      className={styles.light}
    />
  );
}
