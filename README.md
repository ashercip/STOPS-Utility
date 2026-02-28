# STOPS Utility Dashboard

Local-first dashboard for setting up, calibrating, and running STOPS project scenarios with a guided workflow.

## What this includes

- Three linked workflow modes:
  - `Existing Conditions Setup`
  - `Calibration`
  - `Project Setup`
- Setup data-availability quiz that recommends a STOPS approach:
  - `Incremental`
  - `Synthetic`
  - `Special Markets 1`
  - `Special Markets 2`
- Workspace loader/initializer:
  - load an existing STOPS folder
  - initialize a folder from the baseline install at `C:\STOPS Calibration\Background\STOPSv2.53Install`
- Progress persistence directly in each workspace:
  - `.stops-utility/dashboard-state.json`
- GIS task runner stubs with script hooks at:
  - `automation/processes/<process-id>.ps1`

## Run

From this repository root:

```powershell
python server.py
```

Open:

```text
http://127.0.0.1:8710
```

## Optional launcher

```powershell
.\launch_dashboard.ps1
```

## Add GIS automation scripts

Drop PowerShell scripts under:

```text
automation/processes
```

Supported process IDs in this first version:

- `station-buffers`
- `district-build`
- `ped-environment`
- `transit-path-diagnostics`

Each script is called as:

```powershell
powershell -File <script> <workspace_path> <json_parameters>
```

## Next build targets

- Parse STOPS output files and calibrate metrics automatically.
- Integrate GTFS Editor actions directly in the workflow.
- Implement concrete geoprocessing for district/station editing and zonal preparation.
