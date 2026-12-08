"use client";

import { SignIn, SignUp, useAuth } from "@clerk/nextjs";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { safeNext } from "@/lib/safe-next";

type AuthMode = "sign-in" | "sign-up";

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
            <Dialog mode={mode} next={next} onChange={go} onDone={() => router.replace(next)} reduce={!!reduce} />
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

// The card waits briefly for Clerk to draw the form, so it doesn't grow out of an empty
// strip, but never longer than 400 ms: steps with no form (returning from Google, the
// human check, finishing) show a loader instead. Once signed in, it says so and moves on.
function Dialog({
  mode,
  next,
  onChange,
  onDone,
  reduce,
}: {
  mode: AuthMode;
  next: string;
  onChange: (m: AuthMode | null) => void;
  onDone: () => void;
  reduce: boolean;
}) {
  const { isSignedIn } = useAuth();
  const [ready, setReady] = useState(false);
  const [waited, setWaited] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setWaited(true), 400);
    return () => clearTimeout(t);
  }, []);
  // Clerk redirects after sign-in; this is the fallback if it doesn't.
  useEffect(() => {
    if (!isSignedIn) return;
    const t = setTimeout(onDone, 1200);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isSignedIn]);
  const shown = ready || waited || !!isSignedIn;
  return (
    <motion.div
      role="dialog"
      aria-modal="true"
      aria-label={isSignedIn ? "Signed in" : mode === "sign-in" ? "Sign in" : "Create account"}
      aria-busy={!ready}
      className="w-full max-w-[420px] overflow-hidden rounded-3xl bg-white shadow-[0_40px_100px_-30px_rgba(0,0,0,0.45)]"
      initial={{ opacity: 0, y: 16 }}
      animate={shown ? { opacity: 1, y: 0 } : { opacity: 0, y: 16 }}
      exit={{ opacity: 0, y: 8 }}
      transition={{ duration: reduce ? 0 : 0.32, ease: EASE }}
      onClick={(e) => e.stopPropagation()}
    >
      {isSignedIn ? (
        <SignedInNotice reduce={reduce} />
      ) : (
        <>
          <Tabs mode={mode} onChange={onChange} reduce={reduce} />
          <Forms mode={mode} next={next} reduce={reduce} ready={shown} onReady={() => setReady(true)} />
        </>
      )}
    </motion.div>
  );
}

function Spinner() {
  return <span aria-hidden className="h-5 w-5 animate-spin rounded-full border-2 border-stone-200 border-t-ink" />;
}

function SignedInNotice({ reduce }: { reduce: boolean }) {
  return (
    <motion.div
      role="status"
      className="flex flex-col items-center px-8 py-12 text-center"
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: reduce ? 0 : 0.32, ease: EASE }}
    >
      <span aria-hidden className="grid h-12 w-12 place-items-center rounded-full bg-mint text-lg">
        ✓
      </span>
      <p className="mt-4 text-xl font-medium">You&apos;re signed in</p>
      <p className="mt-1 flex items-center gap-2 text-sm text-stone-500">
        <Spinner /> Taking you to your board…
      </p>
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

// Only the active Clerk form is mounted: both use the URL hash for their steps
// (email code, bot check), so two at once would fight over it. On a switch the old
// form fades out, the card keeps its height while Clerk draws the new one, then the
// height animates (in measured pixels, never a scale) as the new form fades in.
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
  const [shown, setShown] = useState(mode);
  const [visible, setVisible] = useState(false);
  const [height, setHeight] = useState<number | "auto">("auto");
  const ref = useRef<HTMLDivElement>(null);
  const visibleRef = useRef(false);
  useEffect(() => {
    visibleRef.current = visible;
  }, [visible]);

  // A pending switch fades the old form out, then swaps in the new one.
  const leaving = mode !== shown;
  useEffect(() => {
    if (!leaving) return;
    const t = setTimeout(
      () => {
        setVisible(false);
        setShown(mode);
      },
      reduce ? 0 : 160,
    );
    return () => clearTimeout(t);
  }, [leaving, mode, reduce]);
  const show = visible && !leaving;

  // Clerk draws its form in several passes. Show it once its size has held for 120 ms;
  // after that, follow its height as steps change.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    // A newly mounted form is never trusted for height until it has settled.
    visibleRef.current = false;
    let settle: ReturnType<typeof setTimeout> | undefined;
    const measure = () => {
      if (visibleRef.current) return setHeight(el.offsetHeight);
      clearTimeout(settle);
      settle = setTimeout(() => {
        if (el.offsetHeight < 120) return;
        setHeight(el.offsetHeight);
        setVisible(true);
        onReady();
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
  }, [shown]);

  const dir = shown === "sign-in" ? -1 : 1;
  return (
    <motion.div
      className="relative overflow-hidden"
      style={{ minHeight: show ? undefined : 200 }}
      initial={false}
      animate={{ height }}
      transition={{ duration: reduce || !ready ? 0 : 0.38, ease: EASE }}
    >
      <AnimatePresence>
        {!show && (
          <motion.p
            key="loader"
            role="status"
            className="absolute inset-0 flex items-center justify-center gap-2 text-sm text-stone-500"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1, transition: { delay: reduce ? 0 : 0.25, duration: 0.2 } }}
            exit={{ opacity: 0, transition: { duration: 0.15 } }}
          >
            <Spinner /> Just a moment…
          </motion.p>
        )}
      </AnimatePresence>
      <motion.div
        key={shown}
        ref={ref}
        className="flex justify-center px-2 pb-4"
        initial={{ opacity: 0, x: dir * 24 }}
        animate={{ opacity: show ? 1 : 0, x: show ? 0 : dir * 24 }}
        transition={{ duration: reduce ? 0 : show ? 0.32 : 0.16, ease: EASE }}
      >
        {shown === "sign-in" ? (
          <SignIn routing="hash" forceRedirectUrl={next} appearance={formAppearance} />
        ) : (
          <SignUp routing="hash" forceRedirectUrl={next} appearance={formAppearance} />
        )}
      </motion.div>
    </motion.div>
  );
}
