$ErrorActionPreference = 'Stop'

$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

$images = @(
  @{ Name = 'store-web:dev'; Dockerfile = 'web/Dockerfile'; Context = '.' },
  @{ Name = 'store-api:dev'; Dockerfile = 'application/Dockerfile'; Context = 'application' },
  @{ Name = 'review-worker:dev'; Dockerfile = 'worker/Dockerfile'; Context = 'worker' }
)

foreach ($image in $images) {
  Write-Host "Building $($image.Name)..."
  docker build -t $image.Name -f $image.Dockerfile $image.Context
  if ($LASTEXITCODE -ne 0) { throw "Docker build failed for $($image.Name)" }
}

$minikubeExe = (Get-Command minikube -ErrorAction Stop).Source
$profile = 'minikube'
$nodeJson = & $minikubeExe -p $profile node list -o json
if ($LASTEXITCODE -ne 0 -or -not $nodeJson) { throw 'Minikube node list was empty or failed.' }
$nodes = @($nodeJson | ConvertFrom-Json)
if ($nodes.Count -eq 0) { throw 'Minikube returned no nodes.' }

foreach ($node in $nodes) {
  $nodeName = $node.Name
  foreach ($image in $images) {
    Write-Host "Loading $($image.Name) into $nodeName..."
    docker save $image.Name -o "$env:TEMP\minikube-image.tar"
    if ($LASTEXITCODE -ne 0) { throw "docker save failed for $($image.Name)" }
    docker cp "$env:TEMP\minikube-image.tar" "${nodeName}:/tmp/minikube-image.tar"
    if ($LASTEXITCODE -ne 0) { throw "Could not copy image archive to $nodeName" }
    docker exec $nodeName ctr -n k8s.io images import /tmp/minikube-image.tar
    if ($LASTEXITCODE -ne 0) { throw "Could not import $($image.Name) into $nodeName" }
    docker exec $nodeName rm -f /tmp/minikube-image.tar | Out-Null
  }
}

Remove-Item "$env:TEMP\minikube-image.tar" -Force -ErrorAction SilentlyContinue
Write-Host 'All local images built and loaded into every Minikube node.'
