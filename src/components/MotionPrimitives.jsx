"use client";
import { motion, useReducedMotion } from "framer-motion";

export function MotionSection({ children, ...props }) {
  const reduced = useReducedMotion();
  return (
    <motion.section
      {...props}
      initial={reduced ? false : { opacity: 0.65 }}
      whileInView={{ opacity: 1 }}
      viewport={{ once: true, amount: 0.08 }}
      transition={{
        type: "tween",
        duration: reduced ? 0 : 0.24,
        ease: "easeOut",
      }}
    >
      {children}
    </motion.section>
  );
}
