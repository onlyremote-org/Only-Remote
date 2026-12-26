// This file configures the initialization of Sentry on the client.
// The added config here will be used whenever a users loads a page in their browser.
// https://docs.sentry.io/platforms/javascript/guides/nextjs/

import * as Sentry from "@sentry/nextjs";

Sentry.init({
  dsn: "https://4d4cb3214b59533edeb8fd786c6a2647@o4511203969728512.ingest.us.sentry.io/4511203974447104",

  // Add optional integrations for additional features
  integrations: [Sentry.replayIntegration({
    // CIPA/Privacy compliance: mask all text inputs and block media to prevent keystroke recording
    maskAllText: true,
    blockAllMedia: true,
  })],

  // Sample 10% of traces to reduce server/tunnel load while keeping performance visibility
  tracesSampleRate: 0.1,
  // Enable logs to be sent to Sentry
  enableLogs: true,

  // Define how likely Replay events are sampled.
  // This sets the sample rate to be 2% to limit tunnel bandwidth and server load.
  replaysSessionSampleRate: 0.02,

  // Define how likely Replay events are sampled when an error occurs.
  replaysOnErrorSampleRate: 1.0,
});

export const onRouterTransitionStart = Sentry.captureRouterTransitionStart;
