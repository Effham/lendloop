"use client";

import { SignIn, SignUp } from "@clerk/nextjs";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, useState } from "react";

export type AuthMode = "sign-in" | "sign-up";

// Where to land after auth. Only same-site paths, so `?next=` can't send users off-site.
export function safeNext(next: string | null): string {
  return next && next.startsWith("/") && !next.startsWith("//") ? next : "/tools";
}

const EASE = [0.22, 1, 0.36, 1] as const;

// Clerk's own footer link would navigate (and scroll the page); the tab switch above
// the form replaces it, so the footer action is hidden inside this modal.
const formAppearance = { elements: { footerAction: { display: "none" } } };

// Opened by `?auth=sign-in|sign-up`. Both Clerk forms stay mounted while the modal is
// open, so switching is a cross-fade between two finished forms, and the card's height
// is animated from measured pixel values (never a scale transform, which would stretch
// the text).
export function AuthModal() {
  const params = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();
  const reduce = useReducedMotion();
  const raw = params.get("auth");
  const mode: AuthMode | null = raw === "sign-in" || raw === "sign-up" ? raw : null;
  const next = safeNext(params.get("next"));

  const go = (m: AuthMode | null) => {
    const q = new URLSearchParams(params);
    if (m) q.set("auth", m);
    else {
      q.delete("auth");
      q.delete("next");
    }
    router.replace(q.size ? `${pathname}?${q}` : pathname, { scroll: false });
  };

  useEffect(() => {
    if (!mode) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") go(null);
    };
    window.addEventListener("keydown", onKey);
    document.documentElement.classList.add("modal-open");
    return () => {
      window.removeEventListener("keydown", onKey);
      document.documentElement.classList.remove("modal-open");
    };
  });

  return (
    <AnimatePresence>
      {mode && (
        <motion.div
          key="backdrop"
          className="fixed inset-0 z-50 overflow-y-auto bg-ink/35 backdrop-blur-[2px]"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: reduce ? 0 : 0.25, ease: EASE }}
          onClick={() => go(null)}
        >
          <div className="flex min-h-full items-center justify-center p-4">
            <Dialog mode={mode} next={next} onChange={go} reduce={!!reduce} />
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

// The card stays invisible until Clerk has drawn the form, then fades in at its final
// size, so it never grows out of an empty strip.
function Dialog({
  mode,
  next,
  onChange,
  reduce,
}: {
  mode: AuthMode;
  next: string;
  onChange: (m: AuthMode | null) => void;
  reduce: boolean;
}) {
  const [ready, setReady] = useState(false);
  return (
    <motion.div
      role="dialog"
      aria-modal="true"
      aria-label={mode === "sign-in" ? "Sign in" : "Create account"}
      aria-busy={!ready}
      className="w-full max-w-[420px] overflow-hidden rounded-3xl bg-white shadow-[0_40px_100px_-30px_rgba(0,0,0,0.45)]"
      initial={{ opacity: 0, y: 16 }}
      animate={ready ? { opacity: 1, y: 0 } : { opacity: 0, y: 16 }}
      exit={{ opacity: 0, y: 8 }}
      transition={{ duration: reduce ? 0 : 0.32, ease: EASE }}
      onClick={(e) => e.stopPropagation()}
    >
      <Tabs mode={mode} onChange={onChange} reduce={reduce} />
      <Forms mode={mode} next={next} reduce={reduce} ready={ready} onReady={() => setReady(true)} />
    </motion.div>
  );
}

function Tabs({ mode, onChange, reduce }: { mode: AuthMode; onChange: (m: AuthMode | null) => void; reduce: boolean }) {
  return (
    <div className="flex items-center gap-3 px-6 pt-6">
      <div className="relative grid flex-1 grid-cols-2 rounded-full bg-stone-100 p-1 text-sm font-medium">
        <motion.span
          aria-hidden
          className="absolute top-1 bottom-1 left-1 w-[calc(50%-4px)] rounded-full bg-white shadow-sm"
          animate={{ x: mode === "sign-in" ? "0%" : "100%" }}
          transition={{ duration: reduce ? 0 : 0.35, ease: EASE }}
        />
        {(["sign-in", "sign-up"] as const).map((m) => (
          <button
            key={m}
            type="button"
            onClick={() => onChange(m)}
            aria-pressed={mode === m}
            className={`relative min-h-9 rounded-full transition-colors duration-300 ${mode === m ? "text-ink" : "text-stone-500 hover:text-ink"}`}
          >
            {m === "sign-in" ? "Sign in" : "Create account"}
          </button>
        ))}
      </div>
      <button
        type="button"
        onClick={() => onChange(null)}
        aria-label="Close"
        className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-stone-500 hover:bg-stone-100 hover:text-ink"
      >
        ✕
      </button>
    </div>
  );
}

function Forms({
  mode,
  next,
  reduce,
  ready,
  onReady,
}: {
  mode: AuthMode;
  next: string;
  reduce: boolean;
  ready: boolean;
  onReady: () => void;
}) {
  const refs = { "sign-in": useRef<HTMLDivElement>(null), "sign-up": useRef<HTMLDivElement>(null) };
  const [height, setHeight] = useState<number | "auto">("auto");

  // Follow the active form's real height, including while Clerk is still filling it in.
  useLayoutEffect(() => {
    const el = refs[mode].current;
    if (!el) return;
    let settle: ReturnType<typeof setTimeout> | undefined;
    const measure = () => {
      setHeight(el.offsetHeight);
      // Clerk draws its form in several passes. Call it ready once it has inputs and
      // its size has held for 120 ms.
      clearTimeout(settle);
      settle = setTimeout(() => {
        if (el.querySelector("input")) onReady();
      }, 120);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => {
      ro.disconnect();
      clearTimeout(settle);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode]);

  const panel = (m: AuthMode) => {
    const active = m === mode;
    const dir = m === "sign-in" ? -1 : 1;
    return (
      <motion.div
        ref={refs[m]}
        aria-hidden={!active}
        inert={!active}
        className={`col-start-1 row-start-1 flex justify-center self-start px-2 pb-4 ${active ? "" : "pointer-events-none"}`}
        initial={false}
        animate={{ opacity: active ? 1 : 0, x: active ? 0 : dir * 24 }}
        transition={{ duration: reduce ? 0 : 0.32, ease: EASE, delay: active && !reduce ? 0.06 : 0 }}
      >
        {m === "sign-in" ? (
          <SignIn routing="hash" forceRedirectUrl={next} appearance={formAppearance} />
        ) : (
          <SignUp routing="hash" forceRedirectUrl={next} appearance={formAppearance} />
        )}
      </motion.div>
    );
  };

  return (
    <motion.div
      className="overflow-hidden"
      initial={false}
      animate={{ height }}
      transition={{ duration: reduce || !ready ? 0 : 0.38, ease: EASE }}
    >
      <div className="grid">
        {panel("sign-in")}
        {panel("sign-up")}
      </div>
    </motion.div>
  );
}
