@echo off
setlocal

echo [Glassbox] Stopping servers on ports 8000 and 5173 (if running)...
powershell -NoProfile -Command ^
    "$ports = @(8000, 5173); " ^
    "$found = $false; " ^
    "foreach ($p in $ports) { " ^
    "  $conns = Get-NetTCPConnection -LocalPort $p -State Listen -ErrorAction SilentlyContinue; " ^
    "  foreach ($c in $conns) { " ^
    "    $procId = $c.OwningProcess; " ^
    "    if ($procId -and $procId -gt 4) { " ^
    "      Stop-Process -Id $procId -Force -ErrorAction SilentlyContinue; " ^
    "      Write-Host ('[Glassbox] Stopped PID ' + $procId + ' on port ' + $p); " ^
    "      $found = $true; " ^
    "    } " ^
    "  } " ^
    "}; " ^
    "if (-not $found) { Write-Host '[Glassbox] No running Glassbox server found on ports 8000 or 5173.' }"

pause
