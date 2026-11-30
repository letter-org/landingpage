"use client"

import { Analytics } from "@vercel/analytics/next"
import { useEffect, useState } from "react"
import { usePathname } from "next/navigation"
import { analyticsGranted, shouldCollect, syncRoute } from "@/lib/analytics"

export function ConsentedAnalytics() {
  const pathname = usePathname()
  const [enabled, setEnabled] = useState(false)

  useEffect(() => {
    const sync = () => {
      syncRoute(pathname)
      setEnabled(shouldCollect(window.location.hostname, pathname, analyticsGranted() ? "granted" : "denied"))
    }
    sync()
    window.addEventListener("nextletter-consent", sync)
    return () => window.removeEventListener("nextletter-consent", sync)
  }, [pathname])

  if (!enabled) return null
  return <Analytics />
}
