# Copy/Paste PowerShell Runbook: Phases 6–8 and Submission

This is the current local runbook for the project in `C:\Users\maria\Documents\UniCaribe\SI`. FluxCD Phase 5 is excluded. Commands are separated into clearly marked PowerShell blocks. Explanations and expected results are **not** PowerShell commands.

> **Before starting:** Minikube nodes share one physical computer; they do not prove separate-host K3s high availability. The dev overlay intentionally runs Kubernetes API and worker at zero replicas because Kubernetes `database-proxy` is missing. Compose remains the working application runtime. Mimir/MinIO are disabled because Quay rejected the MinIO image pulls; local metrics use Prometheus. Wazuh PVCs are Bound but manager pods are stopped because required Wazuh ConfigMap/Secrets and the indexer/dashboard are missing.

## A. One-time start and status check

### A1. Open the project folder

**COPY THIS POWERSHELL BLOCK:**

```powershell
Set-Location 'C:\Users\maria\Documents\UniCaribe\SI'
```

### A2. Start the existing Minikube profile, if stopped

This starts the existing profile and refreshes its kubectl context. It does not delete or recreate it.

**COPY THIS POWERSHELL BLOCK:**

```powershell
minikube update-context -p minikube
minikube start -p minikube
kubectl get nodes -o wide
```

**Expected:** the control-plane node and both workers show `Ready`. If the cluster API is unreachable, run `minikube status -p minikube`; do not run `minikube delete`.

### A3. Inspect the important workloads

**COPY THIS POWERSHELL BLOCK:**

```powershell
kubectl get pods -n observability -o wide
kubectl get pods -n store-prometheus -o wide
kubectl get pods -n store-dev -o wide
kubectl get pods -n wazuh -o wide
kubectl get pvc -A
kubectl get events -A --sort-by=.lastTimestamp | Select-Object -Last 40
```

Prometheus is in namespace `observability`, not `store-prometheus`. API/worker at zero replicas in `store-dev` is intentional until the missing data services are implemented.

## B. Grafana: start it at `http://localhost:3001`

The project Grafana is the Kubernetes Service `lgtm-grafana` in namespace `observability`. Kubernetes Service port is `80`; Grafana container port is `3000`; the requested Windows browser port is `3001`. Do not change any of those project values. The standalone Docker container `eloquent_williams` is unrelated and does not replace the Kubernetes Grafana.

### B1. Check the pod and service

**COPY THIS POWERSHELL BLOCK:**

```powershell
kubectl get pods -n observability -l app.kubernetes.io/name=grafana -o wide
kubectl get service lgtm-grafana -n observability -o wide
kubectl get endpoints lgtm-grafana -n observability -o wide
kubectl rollout status deployment/lgtm-grafana -n observability --timeout=180s
```

**Expected:** one Grafana pod `1/1 Running`; the Service exposes `80/TCP`; the endpoint shows a pod IP on target port `3000`.

### B2. Forward port 3001

Open **PowerShell window 1** and run this command. Leave that window open while using Grafana.

**COPY THIS POWERSHELL BLOCK:**

```powershell
kubectl port-forward -n observability service/lgtm-grafana 3001:80
```

**Expected terminal message:** `Forwarding from 127.0.0.1:3001 -> 3000`.

Open a second PowerShell window and test the health endpoint.

**COPY THIS POWERSHELL BLOCK:**

```powershell
Invoke-WebRequest -UseBasicParsing http://localhost:3001/api/health
```

**Expected:** HTTP `200`. Then open `http://localhost:3001` in the browser.

### B3. If port 3001 says “address already in use”

Find the process owning the port.

**COPY THIS POWERSHELL BLOCK:**

```powershell
Get-NetTCPConnection -LocalPort 3001 -State Listen -ErrorAction SilentlyContinue |
  Select-Object LocalAddress,LocalPort,OwningProcess,
    @{Name='Process';Expression={(Get-Process -Id $_.OwningProcess -ErrorAction SilentlyContinue).ProcessName}}
```

If the owner is an old `kubectl.exe` port-forward, close that old PowerShell window or stop only that process after confirming its command line:

**COPY THIS POWERSHELL BLOCK:**

```powershell
$owner = Get-NetTCPConnection -LocalPort 3001 -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1 -ExpandProperty OwningProcess
Get-CimInstance Win32_Process -Filter "ProcessId=$owner" | Select-Object ProcessId,Name,CommandLine
```

If it is the Grafana port-forward, close its terminal with `Ctrl+C`; then rerun the `kubectl port-forward` block above. Do not kill an unknown process. The stopped Docker container named `grafana` has a 3000 port binding, not 3001. The running `eloquent_williams` container has no host port mapping; neither one is the Kubernetes Grafana.

## C. Prometheus and the Distributed Store Overview dashboard

This local profile uses Prometheus, not Mimir. Grafana datasource UID is `prometheus`. The chart revision is deployed, the Grafana pod is Ready, and dashboard/alert mounts are present. Prometheus scrapes its own metrics, Collector metrics on `9464`, Tempo on `3200`, and Loki on `3100`.

### C1. Reapply local observability manifests

Run from the project root.

**COPY THIS POWERSHELL BLOCK:**

```powershell
kubectl apply -k deploy\platform\observability
kubectl rollout status deployment/store-prometheus -n observability --timeout=180s
kubectl rollout status deployment/otel-collector -n observability --timeout=180s
kubectl get configmap grafana-dashboard-store-overview grafana-alert-provisioning store-prometheus-config -n observability
```

**Expected:** all three ConfigMaps are found, and both `store-prometheus` and `otel-collector` rollouts complete successfully.

### C2. Forward Prometheus on local port 9090

Open **PowerShell window 2**. Leave the command running. If a later restart closes it, run it again.

**COPY THIS POWERSHELL BLOCK:**

```powershell
kubectl port-forward -n observability service/store-prometheus 9090:9090
```

**Expected terminal message:** `Forwarding from 127.0.0.1:9090 -> 9090`.

Open **PowerShell window 3** and check Prometheus readiness and targets.

**COPY THIS POWERSHELL BLOCK:**

```powershell
Invoke-WebRequest -UseBasicParsing http://localhost:9090/-/ready
$targets = (Invoke-WebRequest -UseBasicParsing 'http://localhost:9090/api/v1/targets').Content | ConvertFrom-Json
$targets.data.activeTargets | Select-Object @{Name='Job';Expression={$_.labels.job}},health,lastError,scrapeUrl
(Invoke-WebRequest -UseBasicParsing 'http://localhost:9090/api/v1/query?query=up').Content
```

**Expected:** readiness returns success; target jobs `prometheus`, `otel-collector`, `tempo`, and `loki` all show `health = up` and an empty `lastError`. This was verified after correcting Prometheus to scrape Collector port `9464`. If a target is down, inspect it before blaming Grafana:

**COPY THIS POWERSHELL BLOCK:**

```powershell
kubectl get service,endpoints otel-collector -n observability -o wide
kubectl logs deployment/otel-collector -n observability --tail=80
kubectl logs deployment/store-prometheus -n observability --tail=80
```

Do not restart Prometheus until you have saved the target error. A rollout closes its local port-forward; after restart open a new Prometheus port-forward window.

### C3. Open and verify the dashboard

In the browser, open `http://localhost:3001`, then **Dashboards → Browse → Distributed system → Distributed Store Overview**. The dashboard has panels for scrape-target health, Collector received metric points, Tempo process CPU, Loki process CPU, API request rate, and API 5xx rate.

**Expected:** scrape-target/Tempo/Loki panels have samples after Prometheus scrapes; the Collector metrics panel may remain empty until a metrics-producing client emits metrics. API panels are expected to have no data because API and worker are set to zero replicas until a Kubernetes MariaDB/Galera proxy exists. Do not display blank API panels as proof of API telemetry.

The alert `Grafana provisioning smoke test` must remain **paused**. It only proves file provisioning. A real notification test needs a working query, contact point, and an intentionally triggered test condition. Save redacted screenshots in `evidence/`.

### C4. Test logs and traces

No service logs or traces appear merely because their pods are running. A client must send log/trace telemetry into the Collector. API/worker OTEL is disabled because those Deployments are stopped; browser OTEL is not enabled because its application path/CORS is not verified.

Use Grafana **Explore → Tempo** and **Explore → Loki** only after an OTLP client sends traces/logs. Verify a query returns actual records before recording evidence. Keep Mimir marked deferred; do not add a fake Mimir datasource.

## D. Wazuh status and safe local actions

### D1. Current verified state

The `wazuh-storage` StorageClass alias was created using Minikube's hostpath provisioner. Its three Wazuh PVCs are **Bound**. The Wazuh manager StatefulSets were scaled to zero to stop repeated failed mounts while retaining PVCs. Their pod templates require ConfigMap `wazuh-conf` and Secrets `indexer-certs` and `wazuh-authd-pass`, which are absent. No Wazuh indexer/dashboard deployment is confirmed. Thus Wazuh is **not a working deployment**.

**COPY THIS POWERSHELL BLOCK to inspect status:**

```powershell
kubectl get storageclass standard wazuh-storage
kubectl get statefulsets,pods,services,pvc -n wazuh -o wide
kubectl get configmaps,secrets -n wazuh -o name
kubectl get events -n wazuh --sort-by=.lastTimestamp | Select-Object -Last 30
```

Do not print Secret data with `kubectl get secret -o yaml`.

### D2. If the instructor requires full Wazuh

The current manager-only StatefulSets are insufficient. A full deployment needs a matched official version of Wazuh manager, indexer, dashboard, certificates, credentials, Services, and agents. Do not fabricate the missing ConfigMap or Secrets by hand.

Use the official Wazuh installation for the instructor-approved release. Review the release’s values and templates, check requested PVC storage class, resource requirements, host mounts, and RBAC, then render before applying. Use `standard`/`wazuh-storage` only for local Minikube test storage. Create all credentials and TLS certificates using the official generator/installation procedure and keep their files outside Git. Do not call a chart install successful until all components are Ready and the dashboard loads.

If you do not have an approved complete Wazuh release procedure, leave Wazuh scaled to zero, keep the bound PVCs, ask the instructor whether Wazuh may be marked deferred, and include that blocker in the report. Do not scale the partial manager-only StatefulSets up without their ConfigMap/Secrets; they will remain `ContainerCreating` or fail mounts.

## E. Remaining project work with copy/paste PowerShell

### E1. Keep the local app in Compose while Kubernetes dependencies are absent

The Kubernetes dev overlay intentionally uses zero API/worker replicas because `database-proxy` is missing. Compose has the actual Galera proxy, MariaDB/Galera, MongoDB, Redis, and application services.

**COPY THIS POWERSHELL BLOCK to check the Compose stack:**

```powershell
docker compose -f docker-compose.main.yml ps
docker compose -f docker-compose.lab.yml ps
Invoke-WebRequest -UseBasicParsing http://localhost/api/healthz
Invoke-WebRequest -UseBasicParsing http://localhost/api/readyz
```

Expected: Compose services show running/healthy; public health and readiness return HTTP 200. If they do not, inspect only the relevant service:

**COPY THIS POWERSHELL BLOCK:**

```powershell
docker compose -f docker-compose.main.yml logs --tail=80 presentation-entry app1 database-proxy redis mongodb
docker ps -a
```

Do not add production test secrets to Git. Compose Redis remains password-protected; the Kubernetes local Redis auth-disable flag applies only to the unfinished dev overlay.

### E2. Remaining application/Kubernetes dependencies

To resume the Kubernetes application later, implement and verify these before increasing the dev overlay replica counts:

1. A Kubernetes `database-proxy` Service and working MariaDB/Galera backend. The Compose proxy cannot be reached from Minikube.
2. Kubernetes Redis configuration matching `REDIS_PASSWORD_ENABLED=false` in this local test overlay, or explicitly configure a password and update the app Secret consistently.
3. MongoDB credentials/database matching the Kubernetes Secret and service.
4. RabbitMQ credentials/URL in the Kubernetes Secret and working queue definitions.
5. Corrected API/worker images already imported into all Minikube nodes.
6. An ingress controller and IngressClass before enabling the `store.local` Ingress.

Keep replicas at zero until dependencies are ready. To verify the image files exist on all three nodes:

**COPY THIS POWERSHELL BLOCK:**

```powershell
foreach ($node in @('minikube','minikube-m02','minikube-m03')) {
  Write-Host "Checking $node"
  docker exec $node ctr -n k8s.io images ls | Select-String 'store-api:dev|review-worker:dev'
}
```

Then only after the DB proxy and Secrets are proven ready, edit `deploy/overlays/dev/kustomization.yaml` replicas to the intended counts, dry-run/apply, and test `/readyz`:

**COPY THIS POWERSHELL BLOCK after the dependency implementations exist:**

```powershell
kubectl kustomize deploy\overlays\dev | kubectl apply --dry-run=client -f -
kubectl apply -k deploy\overlays\dev
kubectl rollout status deployment/store-api -n store-dev --timeout=180s
kubectl rollout status deployment/review-worker -n store-dev --timeout=180s
kubectl get pods -n store-dev -o wide
```

Expected: all desired API/web/worker replicas Ready. If any pod is not Ready, stop and use `kubectl describe pod` and `kubectl logs --previous` on that pod before continuing.

### E3. Performance/resilience and backups

Reuse the existing measured Compose baseline (100 requests, concurrency 5, zero failures, 485.78 requests/s, p95/p99 17 ms) only as historical evidence. Kubernetes comparison remains pending because its API/worker replicas are zero. Do not compare until Kubernetes routes and dependencies work.

For each matched load test, save the exact target, request count, concurrency, duration, result, and timestamp. Run failures one at a time: one web pod, then one API pod after API readiness; database failures only after checking Galera quorum and having a tested backup. On Minikube, node-failure simulations are same-host tests, not physical-host HA.

For backup/restore: use the existing application-only MariaDB dump procedure, keep the dump in ignored `backups/`, restore into a disposable DB/namespace, and verify product/document counts. Never commit raw dumps or credentials. Add exact commands/results to `OPERATIONS.md` and `TEST-PLAN.md` only after they actually pass.

### E4. CI, Terraform, and final deliverables

**COPY THIS POWERSHELL BLOCK to review the repository before staging:**

```powershell
git status --short
git diff --check
git diff --stat
git check-ignore -v .env evidence\lgtm-current-values.yaml evidence\lgtm-current-manifest.yaml deploy\platform\observability\lgtm-values.local.yaml deploy\platform\observability\mimir-minio-secret.yaml
```

Stage only reviewed source, manifests, runbooks, migration plan/report, test plan, architecture diagram, workflow files, and selected redacted evidence. Never stage `.env`, actual Secrets, kubeconfig, Terraform state, Helm rendered output, generated raw backups, or the local chart archive.

**COPY THIS POWERSHELL BLOCK to stage the intended deliverables; review each path exists first:**

```powershell
git add README.md OPERATIONS.md TEST-PLAN.md ToDo.md docs\submission-checklist.md
git add docs\PLATFORM-MIGRATION-PLAN.md docs\PLATFORM-MIGRATION-IMPLEMENTATION.md docs\PHASES-6-8-AND-SUBMISSION-GUIDE.md docs\architecture.jpg
git add .gitignore .dockerignore application web worker deploy infra scripts .github
git add docker-compose.main.yml docker-compose.lab.yml env.example
```

Add evidence one file at a time only after checking it contains no private data:

**COPY THIS POWERSHELL BLOCK only for individually reviewed files:**

```powershell
git add evidence\smoke-test.txt evidence\failover-app1.txt evidence\failover-web1.txt evidence\final-galera-cluster.txt evidence\store-restore-verification.txt evidence\api-healthz.txt evidence\api-readyz.txt
```

Review staged content before commit:

**COPY THIS POWERSHELL BLOCK:**

```powershell
git diff --cached --name-only
git diff --cached --check
git status --short
```

If a secret/back-up/state file is staged, unstage it using `git restore --staged <path>` before committing. Then commit/push only if these changes are the submission you intend to send:

**COPY THIS POWERSHELL BLOCK when the staged files have been reviewed:**

```powershell
git commit -m "Complete distributed platform migration project"
git push origin main
git rev-parse HEAD
git status --short
```

Open the GitHub repository URL from `git remote -v`, verify the pushed README/plan/report/guide/diagram/evidence, and inspect the Actions run for that commit. Tell the teacher which tests passed and which remain pending; disclose one-host Minikube limits and deferred Wazuh/Mimir/API integration honestly. Never send `.env`, passwords, kubeconfig, Terraform state, rendered Helm secrets, or database dumps.