# Phase 6–8 and GitHub Submission Guide

This guide continues the project plan after Phase 5. FluxCD Phase 5 is excluded. Use Windows PowerShell from the repository root:

```powershell
Set-Location 'C:\Users\maria\Documents\UniCaribe\SI'
```

## Important facts before starting

- Grafana is intended to stay reachable at `http://localhost:3001` via `kubectl port-forward -n observability service/lgtm-grafana 3001:80`. Keep that terminal open.
- The three Minikube nodes share one physical computer. They are useful for local Kubernetes smoke tests, but do not prove three separate K3s hosts, host-level high availability, or production disaster recovery.
- At the latest inspection, Grafana/Loki/Tempo/Collector were running, but Mimir was not installed. API pods were crashing and worker pods could not start. Do not call Phase 6 complete until actual signals, a dashboard, and an alert have been verified.
- The Redis in `store-dev` is currently unauthenticated while the API expects a password, and the `database-proxy` Kubernetes Service is missing. Resolve both before running the API in Kubernetes.
- Do not put `.env`, actual Kubernetes Secret YAML, passwords, kubeconfig, Terraform state, rendered Helm values/manifests, database backups, or credentials into GitHub.

## Phase 6 — OpenTelemetry, LGTM, dashboards, and alerts

### 6.1 Check prerequisites and make the local config safe

**PowerShell commands:**

```powershell
kubectl get nodes -o wide
kubectl get pods -n observability -o wide
kubectl get pods -n store-dev -o wide
kubectl get services -n observability
Get-Command helm -ErrorAction SilentlyContinue
```

Expected: all Minikube nodes `Ready`; Grafana, Loki, Tempo, and Collector pods Ready; Helm resolves in this PowerShell window before a chart upgrade. The API and worker are not expected to be healthy until dependencies and image-loading issue are fixed.

The repository values are at `deploy/platform/observability/values-lgtm.yaml`. They now:

- use Kubernetes Secret references for Grafana and MinIO passwords;
- enable Mimir and Tempo OTLP gRPC/HTTP;
- configure the Mimir Grafana datasource UID as `prometheus`;
- configure Grafana dashboard sidecar/provider and alert ConfigMap mount.

These are **chart values only**; they do not alter the running Helm release until a Helm upgrade is completed. The checked-in file is an overlay, not the complete values file for the existing release.

### 6.2 Verify installed Helm and inspect the current release

You said Helm is already installed. Do not reinstall it. Open a new PowerShell window in the project root and check:

```powershell
Get-Command helm -ErrorAction SilentlyContinue
where.exe helm
helm version
helm list -n observability
```

Expected: `Get-Command` and `where.exe` locate `helm.exe`, `helm version` prints the client version, and `helm list` shows the existing `lgtm` release in namespace `observability`. In this assistant shell, `helm` was not resolvable despite your report that it is installed. If your new PowerShell window also cannot find it, add the directory containing `helm.exe` to Windows PATH, open another new PowerShell window, and rerun the checks. Do not reinstall Helm unless Windows confirms it is absent.

Do not proceed if `helm list` does not show the expected `lgtm` release. Inspect user-supplied values in the terminal without redirecting output to a file. Avoid `helm get values -a` and `helm get manifest` because computed values/manifests can expose default credentials. Let Helm reuse the installed values during the upgrade:

```powershell
helm get values lgtm -n observability -o yaml
helm history lgtm -n observability
```

Never paste the output into a public issue, commit, screenshot, or report. Use the existing local chart archive `lgtm-distributed-3.0.1.tgz` only if it matches the chart version shown by `helm list`:

```powershell
helm show chart .\lgtm-distributed-3.0.1.tgz
helm show values .\lgtm-distributed-3.0.1.tgz | Out-Null
```

Compare the installed chart name/version and all local values with the live release before upgrading. If the chart is not the same chart/version, stop and obtain the exact chart package/repository version first.

### 6.3 Create credentials locally without committing them

The current live Grafana Secret was created by the old chart and its password is not safe to publish. Rotate the admin password during the reviewed chart upgrade. Create two new Secrets in the `observability` namespace before the upgrade:

- `lgtm-grafana-admin` with keys `admin-user` and `admin-password`;
- `mimir-minio-credentials` with keys `rootUser` and `rootPassword`.

Use a strong random password for each; keep them in your password manager. Do not use the placeholder strings in the example templates. Create Secrets without putting the password in a command transcript:

```powershell
$grafanaUser = 'admin'
$grafanaPassword = Read-Host 'Enter a new strong Grafana admin password' -AsSecureString
$grafanaPasswordPlain = [System.Net.NetworkCredential]::new('', $grafanaPassword).Password
kubectl create secret generic lgtm-grafana-admin -n observability `
  --from-literal=admin-user=$grafanaUser `
  --from-literal=admin-password=$grafanaPasswordPlain `
  --dry-run=client -o yaml | kubectl apply -f -
Remove-Variable grafanaPasswordPlain, grafanaPassword

$minioUser = Read-Host 'Enter a MinIO root username'
$minioPassword = Read-Host 'Enter a new strong MinIO root password' -AsSecureString
$minioPasswordPlain = [System.Net.NetworkCredential]::new('', $minioPassword).Password
kubectl create secret generic mimir-minio-credentials -n observability `
  --from-literal=rootUser=$minioUser `
  --from-literal=rootPassword=$minioPasswordPlain `
  --dry-run=client -o yaml | kubectl apply -f -
Remove-Variable minioPasswordPlain, minioPassword
```

If the secret creation command errors, do not paste the credential into the terminal command itself. Resolve PowerShell quoting/permissions first. Confirm only the Secret names and key names, never values:

```powershell
kubectl get secret lgtm-grafana-admin mimir-minio-credentials -n observability
```

The example files `grafana-admin-secret.example.yaml` and `mimir-minio-secret.example.yaml` contain placeholders only. Never apply them or commit a real Secret manifest.

### 6.4 Merge chart values, render, review, upgrade, and verify

Use the existing release values with Helm's `--reuse-values` and apply the checked-in overlay with `-f`. This keeps the old release's settings while the overlay changes Mimir, Tempo OTLP, datasource, mounts, and Secret references. Do not export a rendered values or manifest file.

First render/dry-run against the exact chart archive shown by `helm list`. The dry-run can print generated configuration; do not capture it in evidence or share it unredacted:

```powershell
helm upgrade --install lgtm .\lgtm-distributed-3.0.1.tgz `
  --namespace observability `
  --reuse-values `
  --values deploy\platform\observability\values-lgtm.yaml `
  --dry-run
```

Inspect that it keeps existing settings, uses the two pre-created Secrets, enables Tempo ports 4317/4318, renders the actual Mimir nginx Service name, and mounts the Grafana ConfigMaps. If its name differs from `lgtm-mimir-nginx`, correct the Mimir URL in the values before applying. If Helm reports an immutable change, missing Secret, incompatible schema, or destructive change, stop and correct it.

If the dry-run is safe, repeat the command without `--dry-run`:

```powershell
helm upgrade --install lgtm .\lgtm-distributed-3.0.1.tgz `
  --namespace observability `
  --reuse-values `
  --values deploy\platform\observability\values-lgtm.yaml
```

Wait and inspect:

```powershell
kubectl get pods -n observability -w
kubectl get services -n observability
kubectl get service lgtm-tempo-distributor -n observability -o yaml
kubectl get services -n observability | Select-String 'mimir'
kubectl get deployment lgtm-tempo-distributor -n observability -o yaml
kubectl rollout status deployment/otel-collector -n observability --timeout=180s
```

Do not interrupt the watch until pods settle. If Mimir pods remain Pending or are OOMKilled, inspect `kubectl describe pod`, `kubectl get events -n observability`, and resource usage. Minikube has finite resources; reduce chart replica/resource requests only using the chart’s documented keys and record this as a local smoke topology, not production HA.

### 6.5 Apply the updated Collector configuration

The active manifest is `deploy/platform/observability/otel-collector.yaml`; it now sets:

- OTLP gRPC and HTTP receiver endpoints;
- CORS limited to localhost Grafana port `3001` for the local browser example;
- Prometheus scraping of Collector metrics;
- OTLP trace export to `lgtm-tempo-distributor:4317`;
- Prometheus remote write to Mimir;
- Loki push endpoint export using the legacy Collector Loki exporter for this installed chart; confirm the exporter starts and query logs, then replace with a maintained OTLP log path when the Loki stack is upgraded.

Apply it after the Tempo/Mimir services exist:

```powershell
kubectl apply -k deploy\platform\observability
kubectl rollout restart deployment/otel-collector -n observability
kubectl rollout status deployment/otel-collector -n observability --timeout=180s
kubectl logs deployment/otel-collector -n observability --tail=100
```

Expected: no `no such host`, refused connection, unknown exporter, unsupported exporter, or repeated retry errors for Tempo/Mimir/Loki. This local chart uses the Collector Loki exporter, which is deprecated in the Collector distribution; it is a compatibility path for the current Loki gateway, not the long-term preferred log ingestion. Check `kubectl exec -n observability deployment/otel-collector -- /otelcol-contrib components` and verify the exporter exists in the pinned image. If not, use a supported Loki log receiver/agent or upgrade Loki to a supported OTLP ingestion path. Do not claim signal export passed until the backend query confirms data.

### 6.6 Test Mimir, Loki, and Tempo directly in Grafana

Open `http://localhost:3001` in a browser while the port-forward terminal remains open. In **Connections → Data sources**, test Loki, Tempo, and Mimir. Mimir’s UID must be `prometheus`, matching the dashboard. Capture screenshots of successful **Save & test** results without including credentials.

Send a safe sample trace through the Collector from an application only after its dependency services are healthy. Use an application API request and check **Explore → Tempo** for service `store-catalog-api`. Send sample logs only through the application/Collector path and check **Explore → Loki**. Check Collector metric queries in Mimir Explore, for example `up` and `otelcol_receiver_accepted_spans` if the selected pipeline produces that metric. Record query, time window, result, and screenshot under `evidence/`.

### 6.7 Fix Kubernetes application prerequisites before enabling API/worker telemetry

Do not set `OTEL_ENABLED=true` while API pods crash. First:

1. Inspect `kubectl describe pod` and `kubectl logs --previous` for one API pod.
2. Configure the Kubernetes Redis server and `store-api-secrets` to agree on authentication. The observed Redis server does not require a password while API sends one. Preserve data and verify Redis persistence before changing Redis auth; do not delete its volume to fix credentials.
3. Provide a reachable Kubernetes MariaDB/Galera database proxy Service named `database-proxy`, or update the ConfigMap to the actual stable Service name.
4. Verify the MongoDB Service’s authentication/database matches `MONGO_HOST`, `MONGO_DB`, and Secret values.
5. Load the corrected worker image into all three Minikube nodes using a supported Minikube image-loading tool. The local CLI was missing and direct Docker copy failed; installing Minikube CLI or another officially supported image loader remains necessary.
6. Verify API `/readyz` and worker startup logs, then test review request -> RabbitMQ -> MongoDB and catalog invalidation/refresh.

Only after dependencies pass should you edit `deploy/base/configmap.yaml` and set `OTEL_ENABLED: "true"`. Apply the overlay and verify:

```powershell
kubectl apply -k deploy\overlays\dev
kubectl rollout restart deployment/store-api deployment/review-worker -n store-dev
kubectl rollout status deployment/store-api -n store-dev --timeout=180s
kubectl rollout status deployment/review-worker -n store-dev --timeout=180s
kubectl get pods -n store-dev
```

In Grafana Explore, verify API and worker traces. Keep browser tracing disabled until collector CORS and browser network requests work. `localhost:3001` is only the Grafana UI URL; browser JavaScript cannot use that UI URL as the OTLP endpoint. Use a browser-reachable Collector endpoint/proxy and configure CORS for the actual catalog site origin.

### 6.8 Import and verify dashboard and alert

The checked-in chart overlay explicitly mounts the dashboard JSON ConfigMap and alert-provisioning ConfigMap. After the Helm upgrade:

1. Run `kubectl get configmap grafana-dashboard-store-overview grafana-alert-provisioning -n observability`.
2. Check the Grafana Deployment mounts using `kubectl get deployment lgtm-grafana -n observability -o yaml` and verify the dashboard path and `/etc/grafana/provisioning/alerting` mount.
3. Check Grafana logs for provisioning errors.
3. Browse **Dashboards → Browse** and open **Distributed system → Distributed Store Overview**.
4. Confirm Collector metric panels return data. API panels remain empty until API telemetry arrives.
5. Open **Alerting → Alert rules** and confirm `Grafana provisioning smoke test` is present and paused.
6. Keep the smoke test paused. It proves only that a rule file loaded.
7. Create a real API availability alert using a metric returned by Mimir. Preview it, cause a controlled test outage only after the app is stable, confirm it fires, restore the app, confirm it resolves, and record detection/recovery/notification evidence.

Phase 6 is complete only when traces, metrics, logs, a dashboard, and a real alert have each been verified in their destination. A running pod, valid YAML, successful Helm upgrade, or paused smoke rule alone is insufficient evidence.

## Phase 7 — Wazuh and security hardening

The Wazuh files currently document a design only. Do not say Wazuh is deployed until its manager, indexer, dashboard, agents, and alert path have been tested. You have Helm installed; use the same PowerShell window where `helm version` succeeds. If it is not found there, fix PATH/use a new PowerShell window rather than installing it again.

### 7.1 Prepare the security baseline

1. Confirm with the instructor whether Phase 7 must be fully deployed on the local one-host Minikube cluster or documented as a production design. Wazuh’s manager/indexer/dashboard need substantial memory and storage; check Docker Desktop/Minikube capacity before installing.
2. Save the current state: `kubectl get nodes -o wide`, `kubectl get pods -A`, `kubectl get events -A`, and the existing Compose/Kubernetes evidence.
3. Run `git status --short`; do not expose `.env`, secrets, kubeconfig, private keys, certificate files, backups, or Helm rendered values.
4. Keep Wazuh outside the application's `store-dev` namespace in a dedicated namespace, for example `wazuh`. Use the Wazuh vendor's pinned supported Helm chart/operator and matching versions; do not copy an unreviewed chart URL or manifest.
5. Before applying any chart, inspect its exact values, persistent-volume needs, required capabilities, RBAC, and agent enrollment method. Render it locally and review every privileged mount/host path. Do not give agents cluster-admin.

### 7.2 Install and configure Wazuh

1. Select and pin the Wazuh chart/release version with the instructor. Record the version and official installation source in `deploy/platform/wazuh/README.md`.
2. Create a dedicated namespace and secure credentials through Kubernetes Secrets or an approved secret manager. Use separate credentials for manager/indexer/dashboard. Never place passwords in values checked into Git.
3. Configure persistent storage and resource limits appropriate to the available local cluster. For local Minikube, clearly mark the storage as local/test-only.
4. Render chart manifests and review them. Apply with the vendor's prescribed Helm/Kustomize commands only after checking the render.
5. Verify all Wazuh server components are Ready and persistent volumes are Bound before enrolling agents.
6. Enroll an agent on each host/node that the approved design requires. Minikube nodes share one machine; their agents do not demonstrate independent physical-host monitoring.
7. Enable file-integrity monitoring for a harmless test directory and configure K3s audit-log collection only if the selected Wazuh integration supports the actual K3s log path.

### 7.3 Test security alerts and hardening

1. Add a harmless test file in the monitored directory. Verify a file-integrity alert appears in Wazuh, then remove it and confirm the expected second event.
2. If vulnerability detection is required, verify one agent inventory and record a known test result. Do not introduce a real vulnerable image to a shared environment.
3. Generate a harmless authentication/audit event and verify it reaches Wazuh. Do not test destructive commands on a production host.
4. Save screenshots of agent health, FIM event, alert details, and resolution under `evidence/` with secrets/host identifiers redacted.
5. Implement Kubernetes least privilege: remove unused default service-account permissions, bind only required Roles, and validate with `kubectl auth can-i --as=system:serviceaccount:<namespace>:<serviceaccount> <verb> <resource>`.
6. Enforce Pod Security Admission at an appropriate level after reviewing exceptions. Verify application Pods run non-root, drop Linux capabilities, disallow privilege escalation, and use read-only roots where compatible.
7. Add NetworkPolicies for API, worker, data services, and observability only after mapping required traffic. Test allowed and denied paths.
8. Use TLS for ingress and application endpoints, authentication, rate limits, and secret rotation. Use an approved secret mechanism; Kubernetes Secrets are base64-encoded and require encryption at rest/RBAC protections.
9. Keep image scanning and dependency review in CI. Record findings and accepted exceptions; do not claim a clean scan unless the CI run passes.
10. Update `deploy/platform/wazuh/README.md`, `OPERATIONS.md`, and `TEST-PLAN.md` with exact versions, deployment status, alert evidence, and recovery procedure.

If the one-computer cluster cannot safely run Wazuh, mark full deployment as blocked by resource constraints, finish the security design and chart configuration as a clearly labelled scaffold, and ask the instructor whether documented design is acceptable. Do not imply production security monitoring is live.

## Phase 8 — performance, resilience, backup/restore, and cutover documentation

Use the full safe procedure below. The existing cluster is not ready for Kubernetes load testing: API replicas are crashing and the worker image has not been loaded successfully. Complete the dependencies/rollout first; report pending test values honestly rather than generating numbers against an unhealthy target.

### 8.1 Define comparable test conditions

1. Choose identical test route, request count or duration, concurrency, data set, client location, and warm-up for Compose and Kubernetes.
2. Use the existing Compose baseline as a historical measurement, not a guarantee. Current recorded smoke test: 100 requests, concurrency 5, zero failures, 485.78 requests/s, p95 17 ms, p99 17 ms.
3. Do not compare different endpoints, different request payloads, or a warm cache against a cold cache without labeling the difference.
4. Save raw command output, test parameters, timestamps, and system resource snapshots in `evidence/`.

### 8.2 Re-run Compose baseline and failure tests

Start the main stack first, then the test lab. Keep a backup of any current local evidence before replacing it.

**PowerShell commands from the repository root:**

```powershell
docker compose -f docker-compose.main.yml up -d --build --pull always
docker compose -f docker-compose.lab.yml up -d --build --pull always
docker compose -f docker-compose.main.yml ps
docker compose -f docker-compose.lab.yml ps
```

Expected: main services are running/healthy, the lab dashboard responds at `http://localhost:8090`, and the lab tools are running. Open the dashboard, select **ApacheBench (ab)**, target the same public catalog/API endpoint used in the historical test, and use the same request count (100) and concurrency (5) for comparability. If the UI does not have that preset, run the container script with explicit environment values:

```powershell
docker compose -f docker-compose.lab.yml exec -e TARGET_URL=http://presentation-entry/api/healthz -e REQUESTS=100 -e CONCURRENCY=5 lab-ab sh -c 'mkdir -p /results/phase8-compose-smoke; /runbook/run.sh /results/phase8-compose-smoke'
```

This command is a proposed fixed smoke test; first confirm the route returns HTTP 200 from the host. If the route is not served by the existing stack, use the working public application route and write it down. Save the actual lab output from `/results/phase8-compose-smoke` to `evidence/` only after reviewing it for credentials and private data. Then inspect service state and resource use:

```powershell
docker stats --no-stream
docker compose -f docker-compose.main.yml logs --tail=100
```

Run controlled failover one service at a time. Start a load test, then stop one web replica for a short controlled interval, restore it, and verify recovery. Repeat for one API replica only after API health/readiness passes. For Galera, confirm all three nodes are `Synced` before stopping one non-bootstrap node; never stop multiple members together. Restore it and confirm `wsrep_cluster_size=3`, `wsrep_cluster_status=Primary`, and each member is `Synced`. Do not stop the bootstrap node or attempt volume deletion as a test. Record request totals, errors, outage/recovery durations, and database health in a new evidence file for each run.

### 8.3 Run Kubernetes comparison only after the app is healthy

The current Kubernetes API/worker are not ready; do not run performance claims against them yet. After all dependencies are fixed, all API/web/worker replicas are Ready, and an Ingress controller is actually installed:

1. Save `kubectl get pods -A -o wide`, node status, ingress configuration, and `kubectl get events -A`.
2. Confirm an IngressClass exists and the `store.local` host resolves to the Minikube ingress IP. For local testing only, add a hosts-file mapping if permitted, or use an explicit HTTP Host header. Don’t expose this local service publicly.
3. Verify the chosen catalog/API URL returns HTTP 200 before running load.
4. Use the same route, request count, concurrency, payload, warm-up, and client location as Compose.
3. Record throughput, errors, p50/p95/p99, longest outage, and `kubectl top nodes/pods` if metrics-server is available.
4. Run web pod deletion under load, then API pod deletion under load. Verify remaining replicas serve requests and recover.
5. Run a node failure only if the node is safe to stop and the cluster is recoverable. On Minikube this is a same-host simulation, not host HA. Never describe it as three-server failover.
6. Run database failure only after backups and quorum checks. Verify data integrity and restore the failed node before continuing.
7. Enter actual values in the Kubernetes row of `TEST-PLAN.md`; leave metrics marked Pending if a test cannot be run. For the current Minikube state, the correct status is Pending until API/worker and ingress are functional.

### 8.4 Validate backup and restore

1. Identify each stateful store and its authoritative backup method: MariaDB/Galera, MongoDB, Redis if persistence is part of the data contract, RabbitMQ definitions/messages as required, Grafana/Wazuh configuration, and persistent observability data.
2. Perform the existing MariaDB application-only backup/restore procedure against a disposable database or isolated copy, not the live app database. Confirm the backup command succeeds before continuing.
3. For MongoDB, use `mongodump`/`mongorestore` with the application database and authenticated URI read from a secret environment variable; never put a password directly in the command line or saved transcript. Restore into a disposable database and compare document counts.
4. For Redis, decide whether it is a cache or authoritative data. If cache-only, record that rebuilding the cache is the recovery action. If it holds authoritative data, test an RDB/AOF backup and isolated restore.
5. For RabbitMQ, export definitions and test queue/exchange/binding recreation. Messages are separate from definitions; document whether message durability is in scope and test a controlled message restore only if the assignment requires it.
6. Use application-only logical dumps where possible; avoid non-portable full-system exports unless tested.
3. Write backups to a local ignored `backups/` directory, not `evidence/` if they contain real data. `.gitignore` excludes backups.
4. Verify backup size, timestamp, exit code, and checksum. Never commit the backup itself.
5. Restore into a disposable database/namespace or a safe isolated copy. Verify expected row/document counts and application reads.
6. Record restore duration, data counts, errors, and steps in `evidence/store-restore-verification.txt` and `TEST-PLAN.md`. Keep credentials and dump contents out of evidence.
7. Document RPO/RTO as measured or instructor-approved targets; do not invent values.

### 8.5 Document cutover and operations

Update `OPERATIONS.md` with the actual working commands for start, health checks, rollback, restart, backup/restore, queue/DLQ inspection, alert investigation, and recovery. Include:

- which deployment method is used and which phases are scaffolds;
- Compose and Kubernetes endpoint/port maps;
- how to inspect/readiness check each service;
- safe rollback and database recovery procedure;
- how to access Grafana at `localhost:3001`;
- Nagios remains external for black-box checks;
- what the single-computer Minikube limitation means;
- what requires separate K3s hosts/provider approval.

FluxCD Phase 5 remains excluded and must not be listed as implemented.

## Remaining project-wide work beyond Phases 7 and 8

1. **Decide the infrastructure target with the instructor.** The repository has only local Minikube scaffolding; provider-specific Terraform for three separate K3s servers is not implemented. If the assignment requires real K3s, get the approved VM/cloud provider, budget, network, storage, and credentials process before adding/applying Terraform.
2. **Finish Kubernetes dependencies.** Fix Redis auth mismatch without deleting data, provide MariaDB/Galera `database-proxy`, verify MongoDB auth/URI, then verify API readiness. Load the fixed worker image into Minikube through a supported image-loading method and prove the worker starts.
3. **Finish ingress and app deployment.** Install an ingress controller, verify an IngressClass exists, enable the `store.local` ingress, test web/API routes, then run application and RabbitMQ worker tests. The current Kubernetes API and worker are not healthy.
4. **Replace the one-replica queue starter if HA is a requirement.** The current StatefulSet is one RabbitMQ node. Install the RabbitMQ Cluster Operator, create the approved multi-replica cluster/quorum queues, test retry/DLQ and confirm persistence before claiming queue HA.
5. **Finish Phase 6 end to end.** Use the Helm section above. The overlays are prepared, but Mimir/Tempo OTLP are not live and no trace/metric/log/dashboard/real alert has been verified.
6. **Finish Phase 7 only to the required scope.** Wazuh is a design scaffold. Deploy and test it if resources/instructor approval allow; otherwise document it as blocked/scaffold and request instructor acceptance.
7. **Finish Phase 8 with measured results.** Kubernetes performance is Pending. Run the same test parameters after API, ingress, and worker readiness; complete safe backup/restore; record all results.
8. **Run GitHub Actions.** Workflows exist but have not been run on GitHub. Push a safe commit, inspect CI/security scan results, fix failures, and record the Actions run link/status.
9. **Review assignment deliverables.** Check `docs/submission-checklist.md`, architecture diagram, README, operations, test plan, migration plan/report, and selected evidence. Keep Flux Phase 5 excluded.

## Final project completion checklist

Mark the project ready to submit only after checking each row against evidence:

- [ ] Project plan matches the supplied architecture and marks Flux excluded.
- [ ] Compose baseline and test plan contain measurements and honest pass/fail/pending labels.
- [ ] Kubernetes manifests render and schema-check; actual app pods have been tested separately from dry-run.
- [ ] API and worker dependencies, Secrets, RabbitMQ message flow, retry/DLQ, and cache events are tested.
- [ ] Phase 6 traces, metrics, logs, Grafana dashboard, and real alert are verified end to end.
- [ ] Phase 7 Wazuh alert and Kubernetes security controls are tested, or clearly marked blocked/scaffold with instructor approval.
- [ ] Phase 8 comparable performance, failure, backup/restore, and cutover/runbook evidence is complete or explicitly pending.
- [ ] Three-node Minikube is described as one-host smoke testing, not real multi-host HA.
- [ ] GitHub Actions CI has run on GitHub and its results are recorded. Do not claim the workflow files passed merely because they exist.
- [ ] Evidence selected for GitHub is readable and contains no passwords, tokens, private data, raw backups, or kubeconfig.
- [ ] Architecture diagram and final submission checklist are included.
- [ ] Provider-specific Terraform/K3s work is either complete with separate-host evidence or explicitly identified as blocked/out of scope with instructor approval.
- [ ] RabbitMQ HA is either deployed and tested or honestly labelled as the current single-replica starter.
- [ ] CI/security workflows have an actual GitHub run result, or are explicitly pending.

## GitHub: safely commit and send the project to your teacher

### A. Review repository identity and current branch

From PowerShell at the repository root:

```powershell
git remote -v
git branch --show-current
git status --short
```

Confirm the remote is the repository you intend to submit to and the branch is the expected branch. Ask the instructor before changing visibility or pushing to a different repository.

### B. Check secrets and ignore rules before staging

Do not run `git add .` until you have reviewed all changes. First:

```powershell
git check-ignore -v .env evidence\lgtm-current-values.yaml evidence\lgtm-current-manifest.yaml deploy\platform\observability\grafana-values.local.yaml deploy\platform\observability\mimir-minio-secret.yaml
```

Expected: each sensitive local path is ignored. Confirm no local secret YAML or values file was accidentally tracked:

```powershell
git ls-files | Select-String -Pattern '(^|/)(\.env|.*secret.*\.ya?ml|.*values\.local\.ya?ml|.*tfstate|.*\.sql|.*\.dump|.*kubeconfig)'
```

Inspect all staged candidate evidence manually. Do not include `application-logs.txt`, `final-lab-logs.txt`, rendered Helm manifest/value dumps, `.env`, database dumps, Terraform state, kubeconfig, or Secret YAML unless reviewed and scrubbed for credentials and personal data. Prefer concise evidence summaries and screenshots with secrets/hostnames redacted.

Review exact secret strings locally without printing matching lines into chat or a public terminal recording:

```powershell
$scan = Get-ChildItem -Recurse -File -Exclude *.tgz,*.tar,*.png,*.jpg | Where-Object { $_.FullName -notmatch '\\node_modules\\|\\.git\\|\\terraform_.*\\' }
Select-String -Path $scan.FullName -Pattern 'changeme-dev-only|local-root-password|BEGIN .*PRIVATE KEY|admin-password:|password: [^R]|token: [^R]' -List | Select-Object -ExpandProperty Path
```

Investigate every match. Ignore template placeholders only after confirming they are not real credentials. If a real password was ever pushed, rotate it immediately; deleting the line in a later commit does not remove it from Git history.

### C. Select and stage submission files deliberately

First review modifications:

```powershell
git diff --check
git diff --stat
git status --short
```

Stage only files that belong in the assignment. Check whether each path exists first and adjust to the files actually completed. Example:

```powershell
git add README.md OPERATIONS.md TEST-PLAN.md ToDo.md docs\submission-checklist.md
git add docs\PLATFORM-MIGRATION-PLAN.md docs\PLATFORM-MIGRATION-IMPLEMENTATION.md docs\PHASES-6-8-AND-SUBMISSION-GUIDE.md docs\architecture.jpg
git add .gitignore .dockerignore application web worker deploy infra scripts .github
git add docker-compose.main.yml docker-compose.lab.yml env.example
```

Do not stage a downloaded chart archive (the `.gitignore` excludes `lgtm-distributed-*.tgz`), Terraform executable directory, `.env`, local Helm values, evidence dumps, database backups, or credentials. Stage evidence one file at a time only after reviewing it:

```powershell
git add evidence\smoke-test.txt evidence\failover-app1.txt evidence\failover-web1.txt evidence\final-galera-cluster.txt evidence\store-restore-verification.txt evidence\api-healthz.txt evidence\api-readyz.txt
```

Skip any example file that is absent or any evidence file that has not been inspected.

Only stage the listed evidence files if you have inspected them and they contain no sensitive data. Add selected redacted screenshots individually, e.g. `git add evidence\phase6-dashboard.png`; do not add every image/log automatically.

Check the exact staged file list before committing:

```powershell
git diff --cached --name-only
git diff --cached --check
git status --short
```

If `.env`, secret files, a real credentials file, Terraform state, Helm output dumps, or a backup appears, unstage it before proceeding:

```powershell
git restore --staged <path-to-file>
```

### D. Commit, push, and verify GitHub

Use a descriptive commit message:

```powershell
git commit -m "Complete distributed platform migration project"
git push origin main
```

If the course requires a feature branch or pull request, use the instructor's workflow instead of pushing directly to `main`. Do not force-push.

Verify the push:

```powershell
git status --short
git log -1 --oneline
git rev-parse HEAD
```

Open the repository URL from `git remote -v` in a browser and check that the README, plan, implementation report, guide, architecture diagram, selected evidence, and workflow files are visible. Check the Actions tab; open CI for the pushed commit and record its result. If CI fails, fix it and push a new commit; do not report it as passed.

### E. Send the teacher the repository link and evidence summary

Send the teacher:

1. the GitHub repository URL;
2. the branch/commit hash (`git rev-parse HEAD`);
3. a short list of the main deliverables (plan, implementation report, operations guide, test plan, architecture diagram, selected evidence);
4. the CI run link/result, if it has actually completed;
5. a clear note that Minikube nodes share one physical host and do not prove host-level HA;
6. any still-pending items (especially unverified Wazuh, multi-host K3s/Terraform, or runtime telemetry) rather than claiming completion.

Do not email or upload `.env`, passwords, kubeconfig, Terraform state, raw database backups, or rendered manifests containing Secret data. If the teacher requires a ZIP, create it from the reviewed GitHub repository/download or a carefully selected clean copy, and inspect its contents before sending.