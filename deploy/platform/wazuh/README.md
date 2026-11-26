# Wazuh local Minikube status and safe next steps

## Current verified status

- The alias StorageClass `wazuh-storage` now exists and all three Wazuh PVCs are `Bound` on Minikube's hostpath provisioner.
- The Wazuh manager StatefulSets are scaled to zero. Their pods could not mount ConfigMap `wazuh-conf` and Secrets `indexer-certs` and `wazuh-authd-pass`.
- The `wazuh` namespace does not contain a confirmed Wazuh indexer or dashboard Deployment/StatefulSet. The existing Services alone do not mean those components work.
- Therefore Wazuh is **incomplete/deferred**, not a running security stack. Minikube nodes share one physical host and are not independent security-monitoring hosts.

## Copy/paste status check

Run from the project root in PowerShell.

**COPY THIS POWERSHELL BLOCK:**

```powershell
kubectl get storageclass standard wazuh-storage
kubectl get statefulsets,pods,services,pvc -n wazuh -o wide
kubectl get configmaps,secrets -n wazuh -o name
kubectl get events -n wazuh --sort-by=.lastTimestamp | Select-Object -Last 40
```

Do not show Secret data with `kubectl get secret -o yaml` in screenshots, logs, or shared terminal output.

## If the instructor requires a complete local Wazuh install

Do not scale up the current manager-only StatefulSets: their referenced configuration/certificate Secrets are missing, and an indexer/dashboard is not confirmed. Use the official Wazuh Kubernetes installation matching the version approved by the instructor. It must install the manager, indexer, dashboard, certificates, credentials, Services, persistent storage, and agent enrollment together.

Before installing:

1. Confirm Docker Desktop/Minikube memory and disk are sufficient for manager, indexer, dashboard, and agents. If not, get instructor approval to mark full Wazuh deployment deferred.
2. Obtain the official Wazuh release/manifest source and pin its version. Record the exact source/version here.
3. Keep all passwords and generated certificates out of Git. Use the official generator and store generated Secrets locally/in Kubernetes.
4. Review the rendered manifests for privileged host mounts and RBAC. Do not grant agents cluster-admin.
5. Keep `wazuh-storage` as local/test-only hostpath; it is not production durable or multi-host replicated storage.
6. Apply the official complete install only after Secrets and certificates exist. Do not re-use guessed names/content for `wazuh-conf`, `indexer-certs`, or `wazuh-authd-pass`.

After install, verify:

**COPY THIS POWERSHELL BLOCK:**

```powershell
kubectl get pods,services,pvc -n wazuh -o wide
kubectl get events -n wazuh --sort-by=.lastTimestamp | Select-Object -Last 40
```

All server components and claims must be ready/bound before agent enrollment. If a pod is Pending, inspect it:

**COPY THIS POWERSHELL BLOCK after replacing `<pod-name>` with the exact pod from `kubectl get pods`:**

```powershell
kubectl describe pod <pod-name> -n wazuh
kubectl logs <pod-name> -n wazuh --all-containers --tail=100
```

Enroll an agent by following the exact official deployment instructions. Confirm the agent is active in the dashboard. For a safe FIM proof, create a harmless test file only in the configured monitored folder, verify the file-created alert in the dashboard, remove the file, and verify the removal event. Save redacted screenshots and record the event/detection times in `TEST-PLAN.md`.

## If full Wazuh is not required or cannot fit locally

Leave the manager StatefulSets at zero and retain the Bound PVCs. Do not delete their data. Ask the instructor whether this design/status is acceptable, then document “Wazuh deferred; manager-only scaffold present; no indexer/dashboard/agent alert verified” in the implementation report and submission notes. Do not claim Phase 7 security monitoring is complete.
