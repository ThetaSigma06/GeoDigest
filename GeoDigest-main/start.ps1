# Start GeoDigest full-stack services in separate windows
$root = Split-Path -Parent $MyInvocation.MyCommand.Path

Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$root\backend-java'; mvn spring-boot:run"
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$root\node-worker'; npm.cmd start"
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$root\frontend-react'; npm.cmd start"

Write-Host "Started Spring Boot (8080), Node.js Worker (3001), and React Frontend (3000)."
