import { NodeSDK } from '@opentelemetry/sdk-node';
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-http';
import { OTLPMetricExporter } from '@opentelemetry/exporter-metrics-otlp-http';
import { PeriodicExportingMetricReader } from '@opentelemetry/sdk-metrics';
import { resourceFromAttributes } from '@opentelemetry/resources';
import { ATTR_SERVICE_NAME } from '@opentelemetry/semantic-conventions';
import { getNodeAutoInstrumentations } from '@opentelemetry/auto-instrumentations-node';

const endpoint = process.env.OTEL_EXPORTER_OTLP_ENDPOINT || 'http://otel-collector.observability.svc.cluster.local:4318';
const enabled = process.env.OTEL_ENABLED === 'true';

const sdk = new NodeSDK({
  autoDetectResources: false,
  resource: resourceFromAttributes({
    [ATTR_SERVICE_NAME]: process.env.OTEL_SERVICE_NAME || 'store-catalog-api',
    'deployment.environment': process.env.DEPLOYMENT_ENVIRONMENT || 'dev',
  }),
  traceExporter: new OTLPTraceExporter({ url: `${endpoint}/v1/traces` }),
  metricReader: new PeriodicExportingMetricReader({
    exporter: new OTLPMetricExporter({ url: `${endpoint}/v1/metrics` }),
    exportIntervalMillis: 15000,
  }),
  instrumentations: [getNodeAutoInstrumentations()],
});

if (enabled) sdk.start();

let stopping = false;
const shutdown = () => {
  if (stopping) return;
  stopping = true;
  if (!enabled) return;
  void sdk.shutdown().catch((error) => console.error('OpenTelemetry shutdown failed', error));
};
process.once('SIGTERM', shutdown);
process.once('SIGINT', shutdown);
