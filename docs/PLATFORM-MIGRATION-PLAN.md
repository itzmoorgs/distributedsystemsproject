# Platform Migration Plan

FluxCD Phase 5 is excluded from this implementation. Docker Compose remains the local development environment and performance baseline.

## Target architecture

- GitHub repository -> GitHub Actions -> container registry.
- Terraform provisions the target infrastructure.
- Three K3s server nodes with embedded etcd provide the intended production cluster.
- Ingress with TLS routes to web/Nginx and API Deployments.
- API uses MariaDB Galera plus a database proxy, Redis HA, MongoDB replica set, and RabbitMQ.
- RabbitMQ routes asynchronous review writes and catalog cache invalidation/refresh to a worker.
- OpenTelemetry Collector exports traces, metrics, and logs to Grafana LGTM: Loki, Tempo, Mimir, and Grafana.
- Wazuh manager/indexer/dashboard and Wazuh agents provide host/container security monitoring.
- Nagios remains outside Kubernetes for black-box monitoring.

## Technology decisions

| Area | Choice | Purpose |
|---|---|---|
| Cluster | K3s, three nodes; Minikube only for local developer smoke tests | Multi-node Kubernetes target with embedded-etcd HA semantics |
| Infrastructure as code | Terraform; OpenTofu-compatible configuration desired | Provision network, nodes, and storage |
| GitOps | FluxCD excluded from scope | CI/CD will deploy through GitHub Actions or an approved manual gate |
| CI/CD | GitHub Actions | Test, build, scan, publish, and deploy images |
| Queue | RabbitMQ Cluster Operator | Durable queues, retry, and dead-letter processing |
| Observability | OpenTelemetry plus Grafana LGTM | Centralized traces, metrics, logs, dashboards, and alerts |
| Security | Wazuh plus Kubernetes-native controls | Host/container monitoring, FIM, vulnerability detection, RBAC, TLS, and policy |

## Queue use cases

1. Review writes: API validates a review, publishes `reviews.created`, and a worker persists it to MongoDB. Messages use idempotency keys, retry with backoff, and dead-letter to `reviews.dlq`.
2. Cache invalidation: catalog updates publish `catalog.changed`; consumers invalidate only affected application cache keys.
3. Cache refresh: cache misses publish `catalog.refresh`; a worker warms Redis to reduce stampedes against MariaDB.

## Implementation phases

1. Prepare non-root/versioned application images, `/healthz` and `/readyz`, and environment-based configuration.
2. Provision three K3s nodes and storage using provider-specific Terraform.
3. Deploy web/API workloads, ingress, health probes, resources, and disruption controls.
4. Deploy data operators/services and RabbitMQ/worker.
5. Implement GitHub Actions CI/release workflows. FluxCD is intentionally omitted.
6. Instrument and deploy OpenTelemetry Collector and LGTM dashboards/alerts.
7. Deploy Wazuh and harden Kubernetes, service, ingress, and supply-chain security.
8. Compare performance and resilience with Compose, test backup/restore, and document cutover/runbooks.

## Environment distinction

A local three-node Minikube cluster is for manifest smoke tests only. It is not equivalent to three separate K3s servers. The production-target K3s phase requires a selected VM/cloud provider, approved infrastructure, provider-specific Terraform, and successful three-node readiness evidence.
