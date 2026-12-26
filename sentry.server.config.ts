// This file configures the initialization of Sentry on the server.
// The config you add here will be used whenever the server handles a request.
// https://docs.sentry.io/platforms/javascript/guides/nextjs/

import * as Sentry from "@sentry/nextjs";

Sentry.init({
  dsn: "https://4d4cb3214b59533edeb8fd786c6a2647@o4511203969728512.ingest.us.sentry.io/4511203974447104",

  // Sample 10% of traces to reduce runtime overhead while keeping performance visibility
  tracesSampleRate: 0.1,

  // Enable logs to be sent to Sentry
  enableLogs: true,

  // Avoid attaching default user PII (IP/headers/cookies) to server error reports
  sendDefaultPii: false,

  ignoreErrors: [
    "Failed to parse body as FormData",
  ],
});
