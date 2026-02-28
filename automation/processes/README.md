# GIS Process Scripts

Add one PowerShell file per GIS task:

- `station-buffers.ps1`
- `district-build.ps1`
- `ped-environment.ps1`
- `transit-path-diagnostics.ps1`

The dashboard calls scripts with:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File <script> <workspace_path> <json_parameters>
```

Return non-zero to signal failure.
