import { useEffect } from "react";

/** While a modal is open, the page behind it stays put: only the modal scrolls. */
export function useScrollLock() {
  useEffect(() => {
    const root = document.documentElement;
    const before = root.style.overflow;
    root.style.overflow = "hidden";
    return () => {
      root.style.overflow = before;
    };
  }, []);
}
