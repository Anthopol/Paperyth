"use client"

import * as React from "react"
import { Loader2 } from "lucide-react"
import { Button as ButtonPrimitive } from "@base-ui/react/button"
import type { VariantProps } from "class-variance-authority"
import { cn } from "cn"
import { buttonVariants } from "./button-variants"

type ButtonProps = ButtonPrimitive.Props &
  VariantProps<typeof buttonVariants> & {
    /** Shows the busy state (spinner, disabled), e.g. while its form submits. */
    pending?: boolean
    /** Shown instead of the children while busy (e.g. a <BusyLabel/> with changing words). */
    busyContent?: React.ReactNode
  }

/**
 * Every button guards itself against double actions: when onClick returns a
 * promise, the button is disabled and shows a spinner until it settles, and
 * clicks in between are ignored (even two clicks in the same frame).
 */
function Button({
  className,
  variant = "default",
  size = "default",
  pending,
  busyContent,
  onClick,
  disabled,
  children,
  ...props
}: ButtonProps) {
  const [running, setRunning] = React.useState(false)
  const lock = React.useRef(false)
  const busy = Boolean(pending) || running

  const handleClick: ButtonPrimitive.Props["onClick"] = onClick
    ? (e) => {
        if (lock.current || pending) {
          e.preventDefault()
          return
        }
        const out = (onClick as (ev: typeof e) => unknown)(e)
        if (out && typeof (out as Promise<unknown>).then === "function") {
          lock.current = true
          setRunning(true)
          const done = () => {
            lock.current = false
            setRunning(false)
          }
          ;(out as Promise<unknown>).then(done, done)
        }
      }
    : undefined

  return (
    <ButtonPrimitive
      data-slot="button"
      aria-busy={busy || undefined}
      data-busy={busy || undefined}
      className={cn(
        buttonVariants({ variant, size, className }),
        busy && !busyContent && "[&>svg:not([data-spinner])]:hidden"
      )}
      onClick={handleClick}
      disabled={disabled || busy}
      {...props}
    >
      {busy && busyContent ? (
        busyContent
      ) : (
        <>
          {busy && <Loader2 data-spinner className="animate-spin" aria-hidden />}
          {children as React.ReactNode}
        </>
      )}
    </ButtonPrimitive>
  )
}

export { Button }
