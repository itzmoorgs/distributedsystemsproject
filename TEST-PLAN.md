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
