# Terraform provider setup required

This repository intentionally does not configure cloud resources because the class plan does not name a VM/cloud provider or credentials. Choose the provider approved by your instructor before adding provider-specific resources.

Target: three separate Linux K3s server nodes with embedded etcd, a private network, and persistent storage. Minikube is a local manifest smoke-test cluster and is not this three-server target.

Before any `terraform apply`:

1. Add the chosen provider and pinned version.
2. Put dev/prod variable definitions under `envs/dev` and `envs/prod`.
3. Configure a remote state backend with locking appropriate to that provider.
4. Implement `network`, `k3s-nodes`, and `storage` modules.
5. Run `terraform fmt`, `init`, `validate`, and `plan`.
6. Review the plan and estimated cost with the instructor.
7. Apply only after approval and save node and cluster evidence.

Never commit credentials, state files, or plan files.
