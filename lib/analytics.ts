export const MEASUREMENT_ID = "G-1FE0YLTLMQ"

export const GA_CONFIG = {
  cookie_domain: "nextletter.ch",
  cookie_flags: "SameSite=Lax;Secure",
  send_page_view: false,
  allow_google_signals: false,
  allow_ad_personalization_signals: false,
} as const

export function consentCookie(granted: boolean): string {
  return `nextletter_analytics=${granted ? "granted" : "denied"}; Domain=.nextletter.ch; Path=/; Max-Age=31536000; SameSite=Lax; Secure`
}

const PRODUCTION_HOSTS = new Set(["www.nextletter.ch", "nextletter.ch", "app.nextletter.ch"])
const LANDING_EXACT = new Set([
  "/",
  "/cookies",
  "/cgu",
  "/mentions-legales",
  "/politique-confidentialite",
  "/modeles",
  "/guides",
  "/resilier",
  "/adresse-resiliation",
  "/quand-resilier",
  "/envoyer-lettre-en-ligne-suisse",
  "/preuve-legale-lettre-recommandee-suisse",
  "/changer-assurance-maladie",
  "/comment-faire-opposition-poursuite",
  "/delai-opposition-poursuite",
  "/delai-resiliation-assurance-maladie",
  "/generateur-lettre-suisse",
  "/annuler-poursuite-suisse",
  "/communes",
  "/resilier-assurance-maladie",
])
const LANDING_PREFIX = [
  /^\/modeles\/[a-z0-9-]{1,80}$/,
  /^\/guides\/[a-z0-9-]{1,80}$/,
  /^\/resilier\/[a-z0-9-]{1,80}$/,
  /^\/adresse-resiliation\/[a-z0-9-]{1,80}$/,
  /^\/quand-resilier\/[a-z0-9-]{1,80}$/,
]
const APP_EXACT = new Set([
  "/",
  "/login",
  "/login/forgot-password",
  "/login/reset-password",
  "/dashboard",
  "/dashboard/credits",
  "/dashboard/statistics",
  "/dashboard/settings",
  "/dashboard/settings/billing",
  "/dashboard/settings/organization",
  "/dashboard/onboarding",
])
const ALLOWED_PARAMS = new Set(["method", "campaign", "placement", "value", "currency", "count"])
const REFERRER_SUFFIXES = ["google.com", "google.ch", "bing.com", "duckduckgo.com", "yahoo.com", "facebook.com", "instagram.com", "linkedin.com", "t.co", "twitter.com", "x.com"]

type Gtag = (...args: unknown[]) => void

declare global {
  interface Window {
    dataLayer?: unknown[]
    gtag?: Gtag
  }
}

export function productionHost(hostname: string): boolean {
  return PRODUCTION_HOSTS.has(hostname)
}

export function publicPath(hostname: string, rawPath: string): string | null {
  const path = rawPath.split("?")[0]?.split("#")[0]?.replace(/\/+$/, "") || "/"
  if (path.includes("@") || path.includes("..") || /[A-Z]/.test(path) || !/^\/[a-z0-9/-]*$/.test(path)) return null
  if (hostname === "app.nextletter.ch") return APP_EXACT.has(path) ? path : null
  if (hostname !== "www.nextletter.ch" && hostname !== "nextletter.ch") return null
  if (LANDING_EXACT.has(path) || LANDING_PREFIX.some((pattern) => pattern.test(path))) return path
  return null
}

export function publicReferrer(raw: string | null | undefined): string | undefined {
  if (!raw) return undefined
  let url: URL
  try {
    url = new URL(raw)
  } catch {
    return undefined
  }
  if (url.username || url.password || url.search || url.hash || url.pathname.includes("@")) return undefined
  const host = url.hostname.toLowerCase()
  const allowed = host === "nextletter.ch" || host.endsWith(".nextletter.ch") || REFERRER_SUFFIXES.some((suffix) => host === suffix || host.endsWith(`.${suffix}`))
  if (!allowed) return undefined
  return `${url.origin}${url.pathname}`
}

export function sanitizeParams(params: Record<string, string | number>): Record<string, string | number> {
  const safe: Record<string, string | number> = {}
  for (const [key, value] of Object.entries(params)) {
    if (!ALLOWED_PARAMS.has(key)) continue
    if (typeof value === "string") {
      if (value.length > 80 || /[@/?=&]/.test(value)) continue
      if (key === "currency" && value !== "CHF") continue
      if (key === "method" && value !== "email") continue
    }
    if (typeof value === "number" && !Number.isFinite(value)) continue
    safe[key] = value
  }
  return safe
}

export function pageViewParams(hostname: string, rawPath: string, referrer: string | null): Record<string, string> | null {
  if (!productionHost(hostname)) return null
  const path = publicPath(hostname, rawPath)
  if (!path) return null
  const params: Record<string, string> = {
    page_location: `https://${hostname}${path}`,
    page_title: path,
  }
  const safeReferrer = publicReferrer(referrer)
  if (safeReferrer) params.page_referrer = safeReferrer
  return params
}

export function shouldCollect(hostname: string, rawPath: string, consent: "granted" | "denied" | null): boolean {
  return consent === "granted" && pageViewParams(hostname, rawPath, null) != null
}

export function analyticsGranted(): boolean {
  if (typeof document === "undefined") return false
  return document.cookie.split("; ").includes("nextletter_analytics=granted")
}

export function setAnalyticsConsent(granted: boolean): void {
  if (typeof window === "undefined" || !productionHost(window.location.hostname)) return
  document.cookie = consentCookie(granted)
  if (!granted) clearAnalyticsCookies()
  window.dispatchEvent(new Event("nextletter-consent"))
}

export function syncRoute(pathname: string): void {
  if (typeof window === "undefined") return
  const collect = shouldCollect(window.location.hostname, pathname, analyticsGranted() ? "granted" : "denied")
  ;(window as unknown as Record<string, boolean>)[`ga-disable-${MEASUREMENT_ID}`] = !collect
  if (!collect) {
    window.gtag?.("consent", "update", deniedConsent())
    return
  }
  ensureGtag()
  window.gtag?.("consent", "update", { ...deniedConsent(), analytics_storage: "granted" })
  const params = pageViewParams(window.location.hostname, pathname, document.referrer)
  if (params) window.gtag?.("event", "page_view", params)
}

export function trackEvent(name: string, params: Record<string, string | number> = {}): void {
  if (typeof window === "undefined") return
  const path = publicPath(window.location.hostname, window.location.pathname)
  if (!productionHost(window.location.hostname) || !analyticsGranted() || !path) return
  ensureGtag()
  const hit: Record<string, string | number> = {
    ...sanitizeParams(params),
    page_location: `https://${window.location.hostname}${path}`,
    page_title: path,
  }
  const referrer = publicReferrer(document.referrer)
  if (referrer) hit.page_referrer = referrer
  window.gtag?.("event", name, hit)
}

function ensureGtag(): void {
  if (window.gtag) return
  window.dataLayer = window.dataLayer || []
  window.gtag = function gtag(...args: unknown[]) {
    window.dataLayer?.push(args)
  }
  window.gtag("consent", "default", deniedConsent())
  window.gtag("js", new Date())
  window.gtag("config", MEASUREMENT_ID, GA_CONFIG)
  const script = document.createElement("script")
  script.async = true
  script.src = `https://www.googletagmanager.com/gtag/js?id=${MEASUREMENT_ID}`
  script.onerror = () => undefined
  document.head.appendChild(script)
}

function deniedConsent() {
  return {
    analytics_storage: "denied",
    ad_storage: "denied",
    ad_user_data: "denied",
    ad_personalization: "denied",
  }
}

function clearAnalyticsCookies(): void {
  for (const name of document.cookie.split("; ").map((item) => item.split("=")[0] ?? "")) {
    if (name === "_ga" || name.startsWith("_ga_")) {
      document.cookie = `${name}=; Domain=.nextletter.ch; Path=/; Max-Age=0; SameSite=Lax; Secure`
    }
  }
}
