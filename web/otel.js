// Browser tracing is opt-in. Enable only after Collector OTLP HTTP is reachable
// from the browser and its CORS allowlist includes this site's origin.
const config = window.STORE_OTEL_CONFIG || {};

async function startBrowserTracing() {
  if (config.enabled !== true) {
    console.info('[OTel Browser] Disabled; configure STORE_OTEL_CONFIG and Collector CORS first.');
    return;
  }

  const endpoint = config.collectorUrl || `${window.location.origin}/otlp/v1/traces`;
  const serviceName = config.serviceName || 'store-web-frontend';

  try {
    const [api, sdk, exporter, instrumentation, fetchInst, documentInst] = await Promise.all([
      import('https://esm.sh/@opentelemetry/api@1.9.0'),
      import('https://esm.sh/@opentelemetry/sdk-trace-web@2.0.1'),
      import('https://esm.sh/@opentelemetry/exporter-trace-otlp-http@0.201.0'),
      import('https://esm.sh/@opentelemetry/instrumentation@0.201.0'),
      import('https://esm.sh/@opentelemetry/instrumentation-fetch@0.201.0'),
      import('https://esm.sh/@opentelemetry/instrumentation-document-load@0.48.0'),
    ]);

    const provider = new sdk.WebTracerProvider({
      spanProcessors: [
        new sdk.BatchSpanProcessor(new exporter.OTLPTraceExporter({ url: endpoint })),
      ],
    });
    provider.register();

    instrumentation.registerInstrumentations({
      tracerProvider: provider,
      instrumentations: [
        new fetchInst.FetchInstrumentation({
          propagateTraceHeaderCorsUrls: [new RegExp(config.apiOriginPattern || window.location.origin)],
        }),
        new documentInst.DocumentLoadInstrumentation(),
      ],
    });

    api.trace.getTracer(serviceName).startSpan('browser.telemetry.ready').end();
    console.info(`[OTel Browser] Started ${serviceName}`);
  } catch (error) {
    console.error('[OTel Browser] Failed to initialize', error);
  }
}

void startBrowserTracing();
