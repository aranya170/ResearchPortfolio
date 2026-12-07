import { useEffect } from "react";

// Publishes the pointer position as --mx / --my on <html> (one write per animation frame).
// Global.css draws a soft glow behind the page from them; project cards add a faint
// highlight. Skipped on touch screens and for visitors who prefer reduced motion.
export default function CursorGlow() {
  useEffect(() => {
    const fine = window.matchMedia("(hover: hover) and (pointer: fine)");
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (!fine.matches || calm.matches) return undefined;

    const root = document.documentElement;
    let frame = 0;
    let x = 0;
    let y = 0;

    const paint = () => {
      frame = 0;
      root.style.setProperty("--mx", `${x}px`);
      root.style.setProperty("--my", `${y}px`);
    };
    const onMove = (e) => {
      x = e.clientX;
      y = e.clientY;
      if (!frame) frame = requestAnimationFrame(paint);
    };
    const onLeave = () => {
      root.style.removeProperty("--mx");
      root.style.removeProperty("--my");
    };

    root.classList.add("has-cursor-glow");
    window.addEventListener("pointermove", onMove, { passive: true });
    document.addEventListener("pointerleave", onLeave);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("pointermove", onMove);
      document.removeEventListener("pointerleave", onLeave);
      root.classList.remove("has-cursor-glow");
      onLeave();
    };
  }, []);

  return null;
}
