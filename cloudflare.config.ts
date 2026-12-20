import { bindings, defineConfig, defineWorker } from "cf/config";

export default defineConfig({
  worker: defineWorker({
    name: "edp-caddie-staging",
    entrypoint: "vinext/server/fetch-handler",
    compatibilityDate: "2026-12-20",
    compatibilityFlags: ["nodejs_compat"],
    observability: {
      enabled: true,
      logs: { enabled: true },
      traces: { enabled: true, headSamplingRate: 0.05 },
      issues: { enabled: true },
    },
    assets: {
      htmlHandling: "none",
      notFoundHandling: "none",
      runWorkerFirst: ["/*", "!/_next/static/*", "!/*/_next/static/*"],
    },
    env: {
      ASSETS: bindings.assets(),
      NEXT_PUBLIC_APP_URL: bindings.text(
        "https://edp-caddie-staging.phihungds2.workers.dev"
      ),
      NEXT_PUBLIC_CLUB_NAME: bindings.text("EDP Caddie — Dragon Golf Links"),
      NEXT_PUBLIC_SUPABASE_URL: bindings.text(
        "https://kksscrjcujyuhkcjjosb.supabase.co"
      ),
      NEXT_PUBLIC_SUPABASE_ANON_KEY: bindings.text(
        "sb_publishable_0DtxSB5bMY9gfZBR6OYzpw_9zkJh1eF"
      ),
      NEXT_PUBLIC_ENABLE_PUBLIC_PORTAL: bindings.text("false"),
    },
  }),
});
