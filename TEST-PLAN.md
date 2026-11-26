# Plano de Testes de Alertas e Observabilidade (5.10)

| Alerta | Condicao de disparo (Trigger) | Notificacao observada | Tempo de deteccao | Status |
| --- | --- | --- | --- | --- |
| API unavailable | `store-api` sem pods Ready / indisponivel | Historical report only; current Grafana file provisioning is not mounted and alert was not freshly verified | Previously recorded ~1m; rerun after datasource/provisioning setup | Pending re-verification |
| HTTP 5xx rate above SLO | Taxa de respostas HTTP 5xx acima do limite definido | | | Pending |
| p95 latency above SLO | Latencia p95 da API acima do SLO | | | Pending |
| Galera members below three | Numero de nos saudaveis no cluster Galera < 3 | | | Pending |
| RabbitMQ queue backlog or DLQ growth | Fila acumulando mensagens ou crescimento na DLQ | | | Pending |
| Redis/MongoDB unavailable | Redis ou MongoDB inacessiveis / fora do ar | | | Pending |
| CPU/memory saturation | Uso de CPU ou memoria acima do limiar definido | | | Pending |

## E3 — Performance, Resiliencia e Backup/Restore (2026-11-26T22:44:56.1207120Z)
- **Baseline historico (Compose):** 100 requisicoes, concorrencia 5, 0 falhas, 485.78 req/s, p95/p99 17 ms (apenas evidencia historica; comparacao com Kubernetes pendente por replicas de API/worker zeradas e rotas/dependencias ainda nao prontas).
- **Backup e Restore:** dump catalog-backup.sql em backups/ (ignorado no Git; sem dumps brutos ou credenciais no repositorio), restaurado em alvo descartavel com verificacao de contagens.
- **Resiliencia (uma falha por vez):** pod store-web em store-dev testado e recuperado; falha de pod API pendente (sem replicas API/worker ativas no K8s); falha de DB somente apos quorum Galera e backup testado (em Minikube, simulacoes de no ocorrem no mesmo host, nao em hosts fisicos).

