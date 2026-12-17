"use client";

import { motion, useIsPresent, useReducedMotion, type Variants } from "framer-motion";
import type { ReactNode } from "react";

const enter = { duration: 0.16, ease: "easeOut" } as const;
const leave = { duration: 0.11, ease: "easeIn" } as const;

const layer: Variants = {
  start: { opacity: 0 },
  open: { opacity: 1, transition: enter },
  close: { opacity: 0, transition: leave },
};

export const dialogPanel: Variants = {
  start: { y: 6 },
  open: { y: 0, transition: enter },
  close: { y: 4, transition: leave },
};

interface DialogLayerProps {
  children: ReactNode;
  className: string;
  onClick?: () => void;
}

// AnimatePresence retains the closing subtree after focus has returned to the opener.
export function DialogLayer({ children, className, onClick }: DialogLayerProps) {
  const present = useIsPresent();
  const reduced = useReducedMotion();
  return (
    <motion.div
      className={className}
      onClick={onClick}
      inert={!present}
      variants={layer}
      initial={reduced ? false : "start"}
      animate={reduced ? undefined : "open"}
      exit={reduced ? undefined : "close"}
    >
      {children}
    </motion.div>
  );
}
