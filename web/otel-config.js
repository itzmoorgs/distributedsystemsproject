// Keep disabled until the Collector is browser-reachable and permits this site's CORS origin.
// To enable in a controlled environment, set enabled: true and provide an absolute OTLP URL.
window.STORE_OTEL_CONFIG = window.STORE_OTEL_CONFIG || {
  enabled: false,
  collectorUrl: '/otlp/v1/traces',
  serviceName: 'store-web-frontend',
  apiOriginPattern: window.location.origin,
};
