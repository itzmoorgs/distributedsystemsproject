# RabbitMQ platform deployment

The development proof-of-concept uses the single-replica StatefulSet in `deploy/base/rabbitmq.yaml`. It is not highly available. For the image's HA target, install the RabbitMQ Cluster Operator and define a three-replica RabbitmqCluster with persistent storage and quorum queues. Validate the operator CRD/schema against the chosen cluster before applying.

Expected queues: `reviews.created`, `reviews.dlq`, `catalog.changed`, and `catalog.refresh`. FluxCD is excluded; apply approved manifests with kubectl/Kustomize or deploy through GitHub Actions.
