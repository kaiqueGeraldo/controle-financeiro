// Let navigation proceed immediately. If it stalls, the current page stays usable.
export function beginPageExit() {
  const content = document.querySelector<HTMLElement>(".private-page");
  if (!content?.animate || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  content.animate([{ opacity: 1 }, { opacity: 0.82, offset: 0.65 }, { opacity: 1 }], {
    duration: 150,
    easing: "ease-out",
  });
}
