# Grafana, LGTM, and OpenTelemetry runbook

## Current observed installation

Grafana is installed in namespace `observability`; its Service is `lgtm-grafana:80`. Loki and Tempo are running. The checked-in chart values now request Mimir and Tempo OTLP receivers and reference external Kubernetes Secrets, but those values have not been applied to the live release. The Collector manifest now targets the chart’s actual Tempo distributor, remote-writes metrics to Mimir with tenant header, and sends logs to Loki; these new settings still require a validated Helm upgrade and runtime verification. Grafana’s dashboard/alert ConfigMaps require reviewed chart mounts before loading.

Your requested browser address remains `http://localhost:3001`. It is supplied by a local port-forward; do not change Grafana's Service or container port to 3001. If its PowerShell window closes or the computer restarts, start the port-forward again.

## 1. Start Grafana at localhost:3001

Run in PowerShell from the project root:

```powershell
kubectl port-forward -n observability service/lgtm-grafana 3001:80
```

Leave this terminal window open while using Grafana. In the browser open:

```text
http://localhost:3001
```

If that terminal is closed, the port-forward stops. Restart the same command to restore access on port 3001.

## 2. Log in safely

The current live release uses username `admin`; read its password from the existing Kubernetes Secret without writing it to a file:

```powershell
$encoded = kubectl get secret lgtm-grafana -n observability -o jsonpath='{.data.admin-password}'
$password = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($encoded))
```

Enter username `admin` and the PowerShell variable's value in the browser login form. Do not save the password to Git or capture it in screenshots.

Check the current Grafana health endpoint:

```powershell
Invoke-WebRequest -UseBasicParsing http://localhost:3001/api/health
```

Expected HTTP 200 with a JSON response containing `database: ok`.

## 3. Check installed datasources

The installed Helm release currently provisions Loki and Tempo. The optional `collector-grafana-config.yaml` template is not part of Kustomize, so applying the observability bundle will not overwrite the Helm-owned datasource ConfigMap. The checked-in release values declare Mimir with datasource UID `prometheus`; verify that UID appears only after Mimir is installed and the reviewed Helm upgrade is applied.

- Open **Connections -> Data sources**.
- Confirm Loki and Tempo appear.
- Select **Save & test** for each.

The existing datasources use UIDs `loki` and `tempo`. The example alerts/dashboard templates use a Prometheus datasource UID `prometheus`, but there is no Mimir datasource in the observed installation. Do not run Prometheus/Mimir alert queries until Mimir is installed and a datasource with the matching UID is configured.

## 4. Provision the starter dashboard and paused alert rule

Files created for provisioning:

- `grafana-provisioning-configmaps.yaml`: dashboard ConfigMap (labelled for the Grafana dashboard sidecar) and an alert ConfigMap mounted by the checked-in chart values.
- `grafana-dashboard-provider.yaml`: readable reference provider definition.
- `grafana-dashboard-store-overview.json`: standalone starter dashboard JSON.
- `grafana-alert-rules.yaml`: standalone alerting reference; the active mounted rule is in the ConfigMap above.
- `grafana-provisioning-values.example.yaml`: generic Helm values example; inspect the installed chart schema before use.

The smoke alert is intentionally paused. It proves only that a provisioning file can be loaded; it is not a production alert. Dashboard panels that require Prometheus UID `prometheus` show no data until Mimir/Prometheus and that datasource exist.

Apply the ConfigMaps and Collector resources:

```powershell
kubectl apply -k deploy/platform/observability
```

This creates Kubernetes ConfigMaps and updates the Collector Deployment. Grafana will not load its files until the reviewed chart values are applied. Helm is not installed in the current Windows shell, so install it before changing the release. First inspect the release and preserve the existing values. The rendered current values/manifest contain sensitive default credentials; keep them ignored under `evidence/` and never add them to Git.

```powershell
helm list -n observability
helm get values lgtm -n observability -a | Out-File evidence\lgtm-current-values.yaml
helm get manifest lgtm -n observability | Out-File evidence\lgtm-current-manifest.yaml
```

Review the installed chart name/version and its values schema before editing/upgrading. Do not run `helm upgrade` with the generic example file blindly: it may replace chart settings. Make a copy of the current values, add the required Grafana mounts/sidecars for the ConfigMap labels/paths, then run `helm upgrade --dry-run` first. Apply the upgrade only after the dry-run output is reviewed.

To mount the ConfigMap in the Helm-managed Grafana chart:

1. Use the `helm` executable/PowerShell shell. Install Helm if `Get-Command helm` returns no result; do not use `kubectl edit` for this Helm-managed Deployment because Helm may revert that manual change.
2. Inspect the chart release name, chart, and current values:

   ```powershell
   helm list -n observability
   helm get values lgtm -n observability -a | Out-File evidence\lgtm-current-values.yaml
   helm get manifest lgtm -n observability | Out-File evidence\lgtm-current-manifest.yaml
   ```

3. Copy the current release values into a new local file, for example `deploy\platform\observability\grafana-values.local.yaml`. Do not overwrite the chart’s existing settings with the example file.
4. Review chart version 3.0.1's bundled subchart values. The checked-in overlay uses the chart's `dashboardProviders`, mounts `grafana-dashboard-store-overview` at `/var/lib/grafana/dashboards/distributed-three-tier`, and mounts `grafana-alert-provisioning` at `/etc/grafana/provisioning/alerting`.
5. Keep this full merged values file local if it contains credentials; the checked-in overlay uses secret references. Create `lgtm-grafana-admin` with keys `admin-user`/`admin-password` and `mimir-minio-credentials` with `rootUser`/`rootPassword` in `observability` before upgrading. Never commit the actual Secret YAML.
6. Run `helm upgrade --dry-run` using the actual chart name and complete values file; inspect the resulting Deployment diff. Only then apply the upgrade with the same chart/version and complete values file.
7. Wait for the Grafana rollout and inspect logs.

Do not paste `grafana-provisioning-values.example.yaml` or `values-lgtm.yaml` as a full replacement for the existing release values. Merge the checked-in overlay into a copy of the live complete values, and preserve all existing service, storage, and admin settings. Do not change the Grafana Service/port-forward; local access remains `http://localhost:3001`.

Restart/roll out Grafana after its provisioning files are mounted, then check:

```powershell
kubectl rollout status deployment/lgtm-grafana -n observability --timeout=180s
kubectl logs deployment/lgtm-grafana -n observability --tail=100
```

In the browser, open **Dashboards -> Browse** and look for **Distributed system / Distributed Store Overview**. Open **Alerting -> Alert rules** and confirm `Grafana provisioning smoke test` exists and is paused. If it is absent, file provisioning is not mounted/loaded. This rule is only a provisioning check; it is not an alert firing test. No Data on a metric panel is expected until a Prometheus-compatible datasource is configured and scrapes metrics.

## 5. Apply the checked-in chart overlay, then fix/verify the Collector

The checked-in `values-lgtm.yaml` now requests Mimir, Tempo OTLP gRPC/HTTP, the `prometheus` datasource UID, and Grafana provisioning mounts. It references `lgtm-grafana-admin` and `mimir-minio-credentials`; create those Secrets locally first. Mimir requires MinIO credentials; do not use chart example credentials.

Then edit:

```powershell
notepad deploy/platform/observability/otel-collector.yaml
```

The manifest has been updated to use `lgtm-tempo-distributor.observability.svc.cluster.local:4317`, with chart values enabling the receiver. Apply only after a successful Helm dry-run/upgrade. Then inspect:

```powershell
kubectl apply -f deploy/platform/observability/otel-collector.yaml
kubectl rollout restart deployment/otel-collector -n observability
kubectl rollout status deployment/otel-collector -n observability --timeout=180s
kubectl logs deployment/otel-collector -n observability --tail=100
```

Check that the previous DNS lookup warnings have stopped. Then enable API/worker telemetry only after their Kubernetes data Services are healthy and the Collector can reach Tempo.

## 6. Verify Mimir and the datasource

The checked-in chart overlay enables Mimir and configures datasource UID `prometheus`. It does not enable Mimir in the live cluster until the chart upgrade is run successfully.

1. Select and pin an approved Mimir chart or an LGTM chart configuration that includes Mimir.
2. Install it in `observability` with storage sized for this single computer.
3. Run `kubectl get services -n observability` and identify the actual Mimir query endpoint.
4. Add a Grafana Prometheus-compatible datasource using that actual URL and a stable UID such as `prometheus`.
5. In Grafana, add a Prometheus-compatible datasource with UID `prometheus` only after Mimir/Prometheus is installed. The installed Loki and Tempo services are `lgtm-loki-gateway:80` and `lgtm-tempo-query-frontend:3200`.

After Helm upgrade, verify `lgtm-mimir-nginx` exists and the Grafana `prometheus` datasource passes **Save & test**. The Collector metrics endpoint is not Mimir. The manifest now scrapes the Collector and remote-writes metrics to Mimir; verify actual ingestion before expecting dashboard data.

## 7. Enable instrumentation in workloads

API and worker tracing are controlled by `OTEL_ENABLED`. They currently default to disabled unless that variable is exactly `true`. The Node SDK is preloaded through each package's `npm start` script; keep tracing initialization there only.

Only after Collector and Tempo are ready, add these environment values to both Kubernetes Deployments:

```text
OTEL_ENABLED=true
OTEL_EXPORTER_OTLP_ENDPOINT=http://otel-collector.observability.svc.cluster.local:4318
OTEL_SERVICE_NAME=store-catalog-api   (API)
OTEL_SERVICE_NAME=reviews-worker      (worker)
DEPLOYMENT_ENVIRONMENT=dev
```

Apply/restart the respective Deployment after editing its manifest. Send an API request, open Grafana **Explore -> Tempo**, search for the API service, and confirm a trace appears.

The updated Collector manifest configures Prometheus scraping of its own metrics, Mimir remote-write with tenant header, and OTLP/HTTP log export to Loki. Verify exporter support by starting the updated Collector pod and checking logs; then query metrics in Mimir and logs in Explore. Do not mark signals complete based on YAML alone.

Browser tracing remains disabled by default in `web/otel-config.js`. Enable only after:

1. The Collector has a browser-reachable OTLP HTTP endpoint.
2. Collector CORS allows the site origin.
3. The browser exporter request succeeds in Developer Tools Network.
4. The resulting browser trace appears in Tempo.

## 8. Create/test alerts in Grafana UI

The installed release has no Prometheus/Mimir datasource, so application metric alerts cannot evaluate yet. Keep the provisioned smoke rule paused. To test only Grafana's rule editor before Mimir exists, use the built-in TestData datasource (if enabled), select a constant/random-walk scenario, preview the rule, and delete it after capturing evidence. This does not validate application monitoring or notification delivery. After Mimir/Prometheus is installed and scraping app metrics, create and test production rules. For each rule:

1. Go to **Alerting -> Alert rules -> New alert rule**.
2. Give it a descriptive name and folder.
3. Select the working datasource.
4. Enter a query using a metric that the datasource actually returns.
5. Set an evaluation interval and pending duration.
6. Configure the condition and contact point.
7. Save the rule.
8. Use Grafana’s rule preview/test to confirm it returns data.
9. Trigger a controlled test condition, verify notification, then restore it.
10. Capture screenshots of rule configuration and firing/resolved state.

Recommended rules after metrics are available:

- Store API availability below target.
- API 5xx rate above target.
- API p95 latency above the project SLO.
- Galera cluster size below three.
- RabbitMQ queue backlog or DLQ messages above threshold.
- Redis/MongoDB unavailable.
- Node/pod CPU or memory saturation.

Record alert detection time, false positives, notification channel, and recovery time in `TEST-PLAN.md`.

## 9. Preserve Grafana at localhost:3001

When the port-forward stops, restart it with the same local port:

```powershell
kubectl port-forward -n observability service/lgtm-grafana 3001:80
```

Keep that PowerShell window open. Browse to `http://localhost:3001`. This does not change the Grafana Service’s Kubernetes port.

## Status and cautions

At last runtime inspection Grafana, Loki, Tempo, and Collector pods were Ready, Grafana health at localhost:3001 returned HTTP 200, API pods were restarting, and worker pods were failing configuration. Mimir is absent from the live cluster; the Collector runtime still uses its old invalid Tempo endpoint until the updated manifest is applied. The checked-in Helm overlay is not yet applied, Grafana provisioning is not live, and signals/alerts are not verified. Phase 6 is complete only after the safe Helm upgrade succeeds, all backends/data sources work, traces/metrics/logs are visible, the dashboard loads, and an actual alert is triggered and recovered.
