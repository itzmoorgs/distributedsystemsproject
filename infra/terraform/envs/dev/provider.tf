# Local proof of concept: Terraform manages objects inside the existing Minikube cluster.
# This does not provision VMs or create a K3s cluster.
provider "kubernetes" {
  config_path    = pathexpand("~/.kube/config")
  config_context = "minikube"
}
