// This file configures the initialization of Sentry for edge features (middleware, edge routes, and so on).
// The config you add here will be used whenever one of the edge features is loaded.
// Note that this config is unrelated to the Vercel Edge Runtime and is also required when running locally.
// https://docs.sentry.io/platforms/javascript/guides/nextjs/

import * as Sentry from "@sentry/nextjs";

Sentry.init({
  dsn: "https://4d4cb3214b59533edeb8fd786c6a2647@o4511203969728512.ingest.us.sentry.io/4511203974447104",

  // Keep Edge CPU minimal — disable tracing and logs inside Edge Middleware
  tracesSampleRate: 0,

  enableLogs: false,

  // Avoid attaching default user PII (IP/headers/cookies) to edge error reports
  sendDefaultPii: false,

  ignoreErrors: [
    "Failed to parse body as FormData",
  ],
});
