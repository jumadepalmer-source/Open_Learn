"use client";
import { motion, useReducedMotion } from "framer-motion";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
export default function MotionPage({ children }) {
  const path = usePathname();
  const reduced = useReducedMotion();
  const visited = useRef(new Set());
  const returning = visited.current.has(path);
  useEffect(() => {
    visited.current.add(path);
  }, [path]);
  return (
    <motion.div
      key={path}
      className="route-content"
      initial={reduced || returning ? false : { opacity: 0.65 }}
      animate={{ opacity: 1 }}
      transition={{
        type: "tween",
        duration: reduced ? 0 : 0.18,
        ease: "easeOut",
      }}
    >
      {children}
    </motion.div>
  );
}
