resource "kubernetes_namespace_v1" "migration_dev" {
  metadata {
    name = "migration-dev"

    labels = {
      app         = "distributed-three-tier"
      environment = "dev"
      managed-by  = "terraform"
    }
  }
}

output "namespace" {
  description = "Namespace Terraform manages in the local Minikube cluster."
  value       = kubernetes_namespace_v1.migration_dev.metadata[0].name
}
