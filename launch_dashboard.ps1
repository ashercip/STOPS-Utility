$ErrorActionPreference = "Stop"

$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $scriptDir

Write-Host "Starting STOPS Utility Dashboard..." -ForegroundColor Cyan
python .\server.py
