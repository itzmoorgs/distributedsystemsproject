# Platform Migration Implementation Report

## Scope and target

This report records work toward the supplied architecture: three K3s server nodes with embedded etcd, Terraform, GitHub Actions, RabbitMQ plus a worker, OpenTelemetry/Grafana LGTM, Wazuh, and external Nagios checks. FluxCD Phase 5 is excluded. Docker Compose remains the local development and comparison environment.

## Status summary

| Area | Status | Evidence/notes |
|---|---|---|
| Compose baseline | Implemented and tested | Existing Compose stack and resilience tests |
| API `/healthz` and `/readyz` | Implemented and verified in Compose | Both public URLs returned HTTP 200 after restarting web containers with corrected `proxy_pass` configuration |
| Local Kubernetes | Minikube smoke-test cluster ready | Three Ready nodes on one computer; not three independent K3s servers |
| Terraform | Local namespace resource exists | It does not provision K3s VMs; provider-specific infrastructure remains pending |
| Kubernetes web | Three pods were Ready in the last verified check | The catalog frontend image was corrected; reload/restart the Minikube web Deployment and reconfirm after rebuilding |
| Kubernetes API | Not operational | `mongodb` and `redis` Services exist; `database-proxy` is absent. Current API logs show Redis AUTH is rejected because the Kubernetes Redis service has no password configured while the API uses a password from its Secret |
| Kubernetes worker | Not operational | Old worker image has symbolic USER metadata rejected by Kubernetes runAsNonRoot. Corrected image builds with UID/GID 1000, but import to Minikube is blocked because minikube CLI is unavailable and direct Docker node copy did not work |
| Kustomize manifests | Rendered and client-side dry-run validated | Dry-run is structural validation, not application readiness |
| API/web/worker image builds | Earlier local builds completed; corrected worker image rebuilt successfully | Worker `npm ci` completed during the Docker build; OpenTelemetry packages emit deprecation warnings to review before release |
| RabbitMQ | Single-replica starter only | Not the three-replica RabbitMQ Cluster Operator target |
| GitHub Actions | Workflow files created | CI/release runs have not been executed on GitHub |
| OpenTelemetry | Chart overlay, Collector config, dashboard and paused alert files updated; Grafana/Loki/Tempo/Collector were Ready in last live check | YAML/JSON/Kustomize validation passed; live Helm upgrade not run because Helm is unavailable; Mimir, Tempo OTLP, data ingestion, dashboard load, and real alert remain unverified |
| Wazuh | Design notes created | Wazuh is not deployed; alert path not verified |
| FluxCD | Excluded by project scope | No Flux resources planned |

## Local baseline

Recorded earlier Compose Smoke baseline: 100 requests, concurrency 5, zero failures, 485.78 requests/second, p95 17 ms, p99 17 ms. The public API health/readiness path is now HTTP 200 after correcting the web proxy configuration.

Measured Compose failover and Chaos Monkey results are in `TEST-PLAN.md` and `evidence/`.

## Files created or updated

- `application/tracing.js`: Node SDK and auto-instrumentation; disabled unless `OTEL_ENABLED=true`.
- `application/index.js`: health/readiness endpoints, optional RabbitMQ review publisher, cache-stampede lock, catalog change/refresh message paths.
- `worker/`: review, catalog invalidation, and refresh consumer scaffold; retry/DLQ handling; mysql2/redis dependencies added and lockfile regenerated.
- `web/otel.js` and `web/otel-config.js`: opt-in browser instrumentation; disabled until Collector networking/CORS are configured.
- `deploy/platform/observability/`: Collector, Mimir/Tempo/Grafana Helm overlay with Secret references, dashboard/alert ConfigMaps, example-only Secret templates, Kustomize entrypoint, and detailed runbook. Live Helm release remains unchanged until dry-run/upgrade is completed.
- `deploy/platform/rabbitmq/` and `deploy/platform/wazuh/`: implementation notes.
- `deploy/base/` and `deploy/overlays/`: starter workload manifests.
- `.github/workflows/`: CI, release, and Terraform workflow definitions.
- `infra/terraform/`: local Minikube namespace and provider/module contracts.
- `scripts/load-minikube-images.ps1`: helper for building/importing local images to all Minikube nodes.

## Validation results

- All three Minikube nodes report `Ready`.
- `kubectl kustomize` and client-side dry-run validation passed for dev and observability Kustomize entries after removing a duplicate provisioning resource.
- Earlier API and web image builds completed; corrected `review-worker:dev` rebuilt successfully, including clean `npm ci` and numeric UID/GID 1000. OpenTelemetry package deprecation warnings remain for review.
- API, worker, and browser JavaScript syntax checks passed in Node containers; API/worker tracing entrypoints no longer initialize the SDK twice.
- Compose files pass `docker compose config --quiet`; Terraform formatting and local development configuration validation passed.
- Grafana health at `http://localhost:3001/api/health` returned HTTP 200 while its port-forward was active; Grafana/Loki/Tempo/Collector pods were Ready in latest live check. New Mimir/Tempo OTLP/Collector settings were YAML-validated and Kustomize dry-run passed but were not applied to the Helm-managed stack.
- Initial migration-time public API checks returned HTTP 502 because the running web containers still had stale `proxy_pass http://172.31.0` configuration. After restarting web1/web2/web3 with the corrected bind-mounted configuration, `/api/healthz` and `/api/readyz` both returned HTTP 200.
- OpenTelemetry source syntax and images were checked. Clean npm install timed out and emitted deprecation/peer warnings; an offline install lacked uncached packages. A previous dependency audit reported vulnerabilities. Review the dependency tree before release.

## Current runtime blocker

The latest Kubernetes status is not a successful application migration:

- Latest check: all three web pods and MongoDB/Redis/RabbitMQ pods are Running/Ready. API pods are CrashLoopBackOff/not ready. Worker pods are Pending with CreateContainerConfigError.
- `database-proxy` Service is absent. API logs show Redis AUTH rejection because the Kubernetes Redis service has no password configured while the API uses a password from its Secret. Align Redis server auth and Secret safely before restarting API; do not place credentials in manifests.
- Corrected `review-worker:dev` image builds successfully with UID/GID 1000, but image import is blocked: the minikube CLI is unavailable, and direct copy into node containers did not work. Install/use a Minikube-compatible image load method, import into all three nodes, then restart/verify the worker Deployment.
- No IngressClass is installed; the Ingress manifest is intentionally excluded from the dev Kustomize resources.
- The local RabbitMQ StatefulSet is one replica only, not HA.

Do not apply or present the full dev overlay as working until dependency Services and the runtime Secret exist. Do not claim API/worker readiness based on dry-run output.

## Phase 6 details: OpenTelemetry and LGTM

Target flow:

```text
Browser/Nginx/API/worker -> OpenTelemetry Collector -> Tempo (traces)
                                              -> metrics scrape/export -> Mimir
                                              -> logs exporter -> Loki
Grafana -> Tempo, Mimir, Loki
Nagios remains external for black-box checks.
```

Files currently created:

- `application/tracing.js`: Node SDK plus auto-instrumentation for HTTP, MySQL2, MongoDB, Redis, and AMQP. Enabled only with `OTEL_ENABLED=true`; startup preload occurs through `npm start` only.
- `worker/tracing.js`: worker SDK scaffold. Enabled only with `OTEL_ENABLED=true`; startup preload occurs through `npm start` only.
- `web/otel-config.js` and `web/otel.js`: browser fetch/document-load tracing scaffold, disabled until CORS and a reachable OTLP endpoint exist.
- `deploy/platform/observability/otel-collector.yaml`: Collector Deployment, Service, and ConfigMap. The checked-in configuration accepts OTLP, targets the chart's Tempo distributor, remote-writes metrics to Mimir with tenant header, scrapes Collector metrics, and sends logs to Loki. Runtime support/connectivity is not verified until the Helm upgrade and Collector rollout pass.
- `deploy/platform/observability/values-lgtm.yaml`: Mimir/Tempo OTLP/Grafana mount overlay with Secret references; merge through Helm `--reuse-values`, do not replace complete release values.
- `deploy/platform/observability/grafana-provisioning-configmaps.yaml`: dashboard JSON ConfigMap and paused alert ConfigMap.
- `deploy/platform/observability/mimir-minio-secret.example.yaml` and `grafana-admin-secret.example.yaml`: placeholder templates only; never apply or replace with real credentials in Git.

Grafana, Loki, Tempo, and Collector are deployed and Ready, but end-to-end observability is not verified. The live stack has no Mimir and Tempo distributor does not expose OTLP; the Collector is still running its older invalid endpoint. Checked-in chart values now enable Mimir and Tempo OTLP and mount the Grafana files using Secret references. Collector and Kustomize syntax checks passed, but Helm is unavailable so no live upgrade was applied. No trace, metric, centralized log, provisioned dashboard, or firing alert has been verified. Keep application tracing disabled until the reviewed chart upgrade and backend path succeed.

For the remaining rollout, create the referenced Grafana/MinIO Secrets, install Helm, confirm the local chart package matches the live release, run a dry-run using `--reuse-values` plus the checked-in overlay, and inspect before applying. Keep Grafana access at localhost:3001. Then verify Mimir and Tempo OTLP Services, apply the Collector config, and prove traces/metrics/logs/dashboard/alert end to end. Fix Kubernetes Redis authentication, database proxy, and worker image loading before enabling API/worker tracing. Enable browser tracing only after CORS and browser export work.

## Performance comparison

| Platform | Test | Requests | Concurrency | Failures | Throughput | p95 | p99 |
|---|---|---:|---:|---:|---:|---:|---:|
| Compose | Smoke | 100 | 5 | 0 | 485.78 req/s | 17 ms | 17 ms |
| Kubernetes | Smoke | Pending | Pending | Pending | Pending | Pending | Pending |

Run identical request count, concurrency, target path, and duration against a working Kubernetes Ingress before filling the Kubernetes row.

## Remaining work

1. Decide whether the deliverable is local Minikube smoke testing or three independent K3s servers. Confirm the allowed VM/cloud provider before implementing provider-specific Terraform.
2. Ensure `web/site2/index.html` is the catalog page. Install/use the Minikube CLI or another supported image-load path, import corrected `review-worker:dev` into all Minikube nodes, then restart/verify the worker. Align Kubernetes Redis server authentication with the API Secret and provide the Kubernetes MariaDB/Galera proxy Service; restart API and verify readiness.
3. Deploy/choose Kubernetes MariaDB/Galera proxy, MongoDB replica set, and Redis HA Services; create the runtime Secret locally from `.env`.
4. Install an Ingress controller, verify `kubectl get ingressclass`, then enable the Ingress resource.
5. Deploy API and worker; verify all pods become Ready and test review request -> RabbitMQ -> worker -> MongoDB, retries, idempotency, DLQ, catalog invalidation, and refresh.
6. Run GitHub Actions and review CI failures, Trivy findings, SBOM, image signing, and deployment approvals.
7. Create local Grafana/MinIO Secrets; install Helm; confirm chart match; dry-run with `--reuse-values`; apply reviewed overlay; verify Mimir/Tempo receivers; apply Collector; test data sources, traces, metrics, logs, dashboard, and a real alert. Only then enable application/browser telemetry.
8. Deploy Wazuh, enroll agents, test FIM/vulnerability/audit-log alerts, and verify cluster hardening, TLS, auth, rate limits, and secrets management.
9. Run equal-parameter Compose/Kubernetes performance, pod/node failure, and database backup/restore tests; update `TEST-PLAN.md` with measured data.
10. Capture screenshots and keep a runbook for deploy, rollback, node loss, queue backlog, and security incident.

## One-computer limitations

Minikube nodes run on one physical computer; loss of that computer takes down the whole cluster. This does not prove production host-level HA or DNS-weighted cutover. Compose Keepalived VIPs likewise do not protect against host failure. Full target proof requires separate K3s servers, external ingress/DNS, independent storage, and replicated stateful services.