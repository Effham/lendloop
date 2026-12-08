"use client";

import { SignIn, SignUp } from "@clerk/nextjs";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect } from "react";

export type AuthMode = "sign-in" | "sign-up";

// Where to land after auth. Only same-site paths, so `?next=` can't send users off-site.
export function safeNext(next: string | null): string {
  return next && next.startsWith("/") && !next.startsWith("//") ? next : "/tools";
}

// The modal is driven by the URL (`?auth=sign-in|sign-up`). Clerk's own "Sign up" and
// "Sign in" links point at the other mode's URL, so they switch forms inside this modal
// and Motion animates the change.
export function AuthModal() {
  const params = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();
  const reduce = useReducedMotion();
  const raw = params.get("auth");
  const mode: AuthMode | null = raw === "sign-in" || raw === "sign-up" ? raw : null;
  const next = safeNext(params.get("next"));

  const urlFor = (m: AuthMode) => {
    const q = new URLSearchParams(params);
    q.set("auth", m);
    return `${pathname}?${q}`;
  };
  const close = () => {
    const q = new URLSearchParams(params);
    q.delete("auth");
    q.delete("next");
    router.replace(q.size ? `${pathname}?${q}` : pathname, { scroll: false });
  };

  useEffect(() => {
    if (!mode) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = overflow;
      window.removeEventListener("keydown", onKey);
    };
  });

  const spring = reduce ? { duration: 0 } : { type: "spring" as const, stiffness: 380, damping: 34 };
  const dir = mode === "sign-up" ? 1 : -1;

  return (
    <AnimatePresence>
      {mode && (
        <motion.div
          key="backdrop"
          className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-ink/40 p-4 backdrop-blur-sm"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: reduce ? 0 : 0.2 }}
          onClick={close}
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label={mode === "sign-in" ? "Sign in" : "Sign up"}
            layout
            className="relative w-full max-w-[420px] overflow-hidden rounded-3xl bg-white shadow-[0_40px_100px_-30px_rgba(0,0,0,0.5)]"
            initial={{ opacity: 0, y: 24, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 16, scale: 0.97 }}
            transition={spring}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 px-6 pt-6">
              <div className="relative grid flex-1 grid-cols-2 rounded-full bg-stone-100 p-1 text-sm font-medium">
                {(["sign-in", "sign-up"] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => router.replace(urlFor(m), { scroll: false })}
                    aria-pressed={mode === m}
                    className={`relative z-10 min-h-9 rounded-full transition-colors ${mode === m ? "text-ink" : "text-stone-500 hover:text-ink"}`}
                  >
                    {mode === m && (
                      <motion.span
                        layoutId="auth-tab"
                        className="absolute inset-0 -z-10 rounded-full bg-white shadow-sm"
                        transition={spring}
                      />
                    )}
                    {m === "sign-in" ? "Sign in" : "Create account"}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={close}
                aria-label="Close"
                className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-stone-500 hover:bg-stone-100 hover:text-ink"
              >
                ✕
              </button>
            </div>

            <AnimatePresence mode="popLayout" initial={false} custom={dir}>
              <motion.div
                key={mode}
                custom={dir}
                variants={{
                  enter: (d: number) => ({ opacity: 0, x: d * 40, filter: "blur(4px)" }),
                  center: { opacity: 1, x: 0, filter: "blur(0px)" },
                  exit: (d: number) => ({ opacity: 0, x: d * -40, filter: "blur(4px)" }),
                }}
                initial="enter"
                animate="center"
                exit="exit"
                transition={spring}
                className="flex justify-center px-2 pb-4"
              >
                {mode === "sign-in" ? (
                  <SignIn routing="hash" signUpUrl={urlFor("sign-up")} forceRedirectUrl={next} />
                ) : (
                  <SignUp routing="hash" signInUrl={urlFor("sign-in")} forceRedirectUrl={next} />
                )}
              </motion.div>
            </AnimatePresence>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
