#!/usr/bin/env python3
"""Local STOPS Utility dashboard server."""

from __future__ import annotations

import argparse
from functools import lru_cache
import re
import json
import os
import shutil
import subprocess
import sys
import uuid
import webbrowser
from datetime import datetime, timezone
from http import HTTPStatus
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any
from urllib.parse import urlparse


REPO_ROOT = Path(__file__).resolve().parent
WEB_DIR = REPO_ROOT / "web"
APP_STATE_DIR_NAME = ".stops-utility"
APP_STATE_FILE_NAME = "dashboard-state.json"
BACKGROUND_ROOT_DEFAULT = Path(r"C:\STOPS Calibration\Background")

REFERENCE_PATHS = {
    "guide": BACKGROUND_ROOT_DEFAULT / "Guide",
    "example_model_run": BACKGROUND_ROOT_DEFAULT / "Example Model Run",
    "stops_install": BACKGROUND_ROOT_DEFAULT / "STOPSv2.53Install",
    "gtfs_editor": BACKGROUND_ROOT_DEFAULT / "GTFS Editor",
}

GUIDE_PDF_PATH = BACKGROUND_ROOT_DEFAULT / "Guide" / "STOPS User Guide v2.53.pdf"

CORE_STOPS_DIRS = [
    "datatemplates",
    "Districts",
    "GTFOutput",
    "Inputs",
    "Logfiles",
    "OutputData",
    "Reports",
    "Scratch",
    "Skims",
    "Stops",
]

WORKFLOW_TEMPLATES = {
    "setup": [
        "verify-install",
        "input-assembly",
        "forecast-year",
        "gtfs-test",
        "station-specification",
        "district-definition",
        "stops-data-processing",
        "initial-batch-run",
    ],
    "calibration": [
        "baseline-evaluation",
        "factor-adjustment",
        "rerun-model",
        "metrics-documentation",
        "calibration-lock",
    ],
    "project": [
        "project-gtfs",
        "scenario-run",
        "impact-review",
        "report-package",
        "archive-scenario",
    ],
}

GIS_TASKS = {
    "station-buffers": {
        "title": "Create Station Buffers",
        "description": "Build walk and park-and-ride catchments for all stations.",
    },
    "district-build": {
        "title": "Define District Geography",
        "description": "Compile district/station-group geography and zonal summaries.",
    },
    "ped-environment": {
        "title": "Prepare Ped Environment",
        "description": "Generate pedestrian environment indicators for access modeling.",
    },
    "transit-path-diagnostics": {
        "title": "Transit Path Trace",
        "description": "Run selected origin-destination path diagnostics.",
    },
}

GUIDE_STEP_HINTS: dict[tuple[str, str], dict[str, Any]] = {
    ("setup", "verify-install"): {
        "keywords": ["installation", "directory", "control file"],
        "fallback": "Start by verifying the STOPS install location and required workspace folders before entering project inputs.",
    },
    ("setup", "input-assembly"): {
        "keywords": ["census", "skim", "fare", "route", "input"],
        "fallback": "Assemble census, MPO, skims, fares, and route-count inputs before running model processing steps.",
    },
    ("setup", "forecast-year"): {
        "keywords": ["forecast", "year", "growth"],
        "fallback": "Define base and forecast assumptions consistently so scenario runs are comparable.",
    },
    ("setup", "gtfs-test"): {
        "keywords": ["gtfs", "existing", "no-build", "build"],
        "fallback": "Prepare and validate GTFS feeds for existing, no-build, and build scenarios.",
    },
    ("setup", "station-specification"): {
        "keywords": ["station", "access", "buffer"],
        "fallback": "Build and verify station input definitions used in walk, KNR, and PNR access calculations.",
    },
    ("setup", "district-definition"): {
        "keywords": ["district", "station group", "zonal"],
        "fallback": "Define district and station-group geography before reporting and calibration summaries.",
    },
    ("setup", "stops-data-processing"): {
        "keywords": ["processing", "batch", "prepare", "input"],
        "fallback": "Run STOPS data-processing tasks in sequence to generate model-ready inputs.",
    },
    ("setup", "initial-batch-run"): {
        "keywords": ["batch", "run", "logfiles"],
        "fallback": "Run the initial STOPS batch sequence and review logs for completion and data issues.",
    },
    ("calibration", "baseline-evaluation"): {
        "keywords": ["calibration", "observed", "modeled", "ridership"],
        "fallback": "Compare modeled and observed ridership to establish baseline calibration performance.",
    },
    ("calibration", "factor-adjustment"): {
        "keywords": ["adjust", "factor", "station group", "route"],
        "fallback": "Adjust calibration factors where modeled boardings differ materially from observed counts.",
    },
    ("calibration", "rerun-model"): {
        "keywords": ["rerun", "calibration", "model"],
        "fallback": "Re-run the calibrated model after updating factors and assumptions.",
    },
    ("calibration", "metrics-documentation"): {
        "keywords": ["metrics", "document", "calibration"],
        "fallback": "Document fit metrics and threshold checks used to accept calibration.",
    },
    ("calibration", "calibration-lock"): {
        "keywords": ["lock", "calibrated", "project"],
        "fallback": "Lock the approved calibrated configuration before project forecasting.",
    },
    ("project", "project-gtfs"): {
        "keywords": ["project", "gtfs", "scenario"],
        "fallback": "Prepare project scenario GTFS and supporting edits before forecast runs.",
    },
    ("project", "scenario-run"): {
        "keywords": ["no-build", "build", "run"],
        "fallback": "Run no-build and build scenarios with the calibrated setup.",
    },
    ("project", "impact-review"): {
        "keywords": ["ridership", "impact", "sensitivity"],
        "fallback": "Review ridership differences and perform sensitivity checks on key assumptions.",
    },
    ("project", "report-package"): {
        "keywords": ["report", "table", "summary"],
        "fallback": "Generate summary tables and narrative outputs for project documentation.",
    },
    ("project", "archive-scenario"): {
        "keywords": ["archive", "re-entry", "package"],
        "fallback": "Archive the scenario package for reproducibility and future re-entry.",
    },
}


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def pick_folder_dialog(start_path: str | None = None) -> str | None:
    """Open native folder picker and return selected path."""
    try:
        import tkinter as tk
        from tkinter import filedialog
    except Exception as exc:  # pragma: no cover
        raise ValueError(f"Folder picker is unavailable: {exc}") from exc

    root = tk.Tk()
    root.withdraw()
    root.attributes("-topmost", True)

    options: dict[str, Any] = {
        "title": "Select STOPS workspace folder",
        "mustexist": True,
    }
    if start_path:
        candidate = Path(start_path).expanduser()
        if candidate.exists() and candidate.is_dir():
            options["initialdir"] = str(candidate)

    selected = filedialog.askdirectory(**options)
    root.destroy()
    if not selected:
        return None
    return str(Path(selected))


def write_partial_control_file(workspace_path: Path, draft: dict[str, Any]) -> Path:
    project_name = str(draft.get("project_name", "")).strip()
    system_name = str(draft.get("system_name", "")).strip()
    geography_type = str(draft.get("geography_type", "A2")).strip() or "A2"
    mpo = str(draft.get("mpo", "")).strip()
    gtfs_connections = str(draft.get("gtfs_connections", "04")).strip() or "04"
    approach = str(draft.get("approach_recommendation", "")).strip()
    rationale = str(draft.get("approach_rationale", "")).strip()

    states_raw = draft.get("states", [])
    states: list[str] = []
    if isinstance(states_raw, list):
        states = [str(value).strip() for value in states_raw if str(value).strip()]

    content_lines = [
        "; STOPS Utility partial control file draft",
        "; Review and complete before production runs.",
        f"PROJECT_NAME={project_name}",
        f"SYSTEM_NAME={system_name}",
        f"GEOGRAPHY_TYPE={geography_type}",
        f"MPO={mpo}",
        f"GTFS_CONNECTIONS={gtfs_connections}",
        f"APPLICATION_APPROACH={approach}",
        f"APPROACH_NOTES={rationale}",
    ]

    for idx, state_name in enumerate(states, start=1):
        content_lines.append(f"STATE_{idx}={state_name}")

    content_lines.extend(
        [
            f"SURVEY_RECENT_ALL={str(draft.get('survey_recent_all', ''))}",
            f"SURVEY_SELECT_SERVICES={str(draft.get('survey_select_services', ''))}",
            f"SURVEY_OLD_PLUS_COUNTS={str(draft.get('survey_old_plus_counts', ''))}",
            f"SURVEY_ORIGIN_LATLON={str(draft.get('survey_origin_latlon', ''))}",
            "",
        ]
    )

    output_path = workspace_path / "STOPSUtility.partial.ctl"
    output_path.write_text("\n".join(content_lines), encoding="utf-8")
    return output_path


def app_state_path(workspace_path: Path) -> Path:
    return workspace_path / APP_STATE_DIR_NAME / APP_STATE_FILE_NAME


def ensure_workspace_path(path_value: str) -> Path:
    if not path_value:
        raise ValueError("A workspace path is required.")
    path = Path(path_value).expanduser()
    if not path.is_absolute():
        path = path.resolve()
    return path


def safe_list_children(path: Path) -> list[str]:
    if not path.exists() or not path.is_dir():
        return []
    try:
        return sorted(item.name for item in path.iterdir())
    except OSError:
        return []


def count_files(path: Path) -> int:
    if not path.exists() or not path.is_dir():
        return 0
    count = 0
    for _, _, filenames in os.walk(path):
        count += len(filenames)
    return count


def has_any_matching_file(path: Path, patterns: list[str]) -> bool:
    if not path.exists() or not path.is_dir():
        return False
    for pattern in patterns:
        if any(path.glob(pattern)):
            return True
    return False


def has_project_control_file(workspace_path: Path) -> bool:
    if not workspace_path.exists() or not workspace_path.is_dir():
        return False

    required_markers = ("PROJECT_NAME=", "SYSTEM_NAME=", "MPO=", "GTFS_CONNECTIONS=")

    for ctl in workspace_path.glob("*.ctl"):
        name_upper = ctl.name.upper()
        if name_upper in {"STOPSMENU.CTL", "STOPSUTILITY.PARTIAL.CTL"}:
            continue
        try:
            text = ctl.read_text(encoding="utf-8", errors="ignore").upper()
        except OSError:
            continue
        if all(marker in text for marker in required_markers):
            return True
    return False


def infer_workspace_phase(workspace_path: Path, saved_state: dict[str, Any] | None) -> dict[str, Any]:
    existing_dirs = {name for name in safe_list_children(workspace_path) if (workspace_path / name).is_dir()}
    core_dir_count = sum(1 for directory in CORE_STOPS_DIRS if directory in existing_dirs)
    core_dir_ratio = core_dir_count / len(CORE_STOPS_DIRS)

    gtf_output_dir = workspace_path / "GTFOutput"
    build_tokens = ("BLD", "BUILD")
    nobuild_tokens = ("NOBL", "NOBUILD", "NOBUILD")
    existing_tokens = ("EXST", "EXIST")
    gtf_children = safe_list_children(gtf_output_dir)

    setup_flags = {
        "has_core_structure": core_dir_ratio >= 0.8,
        "has_control_file": has_project_control_file(workspace_path),
        "has_station_inputs": has_any_matching_file(workspace_path / "Inputs", ["*Station*.txt", "*Station*.dat", "*Station*.csv"]),
        "has_gtfs_outputs": len(gtf_children) > 0,
    }

    calibration_flags = {
        "has_logfiles": count_files(workspace_path / "Logfiles") > 0,
        "has_reports": count_files(workspace_path / "Reports") > 0,
        "has_output_data": count_files(workspace_path / "OutputData") > 0,
    }

    project_flags = {
        "has_existing": any(any(token in child.upper() for token in existing_tokens) for child in gtf_children),
        "has_nobuild": any(any(token in child.upper() for token in nobuild_tokens) for child in gtf_children),
        "has_build": any(any(token in child.upper() for token in build_tokens) for child in gtf_children),
    }

    setup_score = sum(1 for value in setup_flags.values() if value) / len(setup_flags)
    calibration_score = sum(1 for value in calibration_flags.values() if value) / len(calibration_flags)
    project_score = sum(1 for value in project_flags.values() if value) / len(project_flags)

    setup_complete = setup_score >= 0.75
    calibration_complete = calibration_score >= 0.67
    project_ready = setup_complete and calibration_complete
    project_complete = project_score >= 0.67

    if saved_state:
        modes = saved_state.get("modes", {})
        setup_complete = bool(modes.get("setup_complete", setup_complete))
        calibration_complete = bool(modes.get("calibration_complete", calibration_complete))
        project_complete = bool(modes.get("project_complete", project_complete))
        project_ready = setup_complete and calibration_complete

    return {
        "scores": {
            "setup": round(setup_score, 2),
            "calibration": round(calibration_score, 2),
            "project": round(project_score, 2),
        },
        "flags": {
            "setup": setup_flags,
            "calibration": calibration_flags,
            "project": project_flags,
        },
        "modes": {
            "setup_complete": setup_complete,
            "calibration_complete": calibration_complete,
            "project_ready": project_ready,
            "project_complete": project_complete,
        },
    }


def default_dashboard_state(workspace_path: Path) -> dict[str, Any]:
    return {
        "version": 1,
        "workspace_path": str(workspace_path),
        "updated_at": utc_now_iso(),
        "active_mode": "setup",
        "workspace_status": "Pending",
        "approach": None,
        "control_file_complete": False,
        "show_setup_quiz": False,
        "wizard_page": 1,
        "wizard_data": {},
        "control_draft": None,
        "control_draft_path": None,
        "processing_steps": {},
        "quiz_answers": {},
        "checklists": {
            mode: {step_id: False for step_id in step_ids}
            for mode, step_ids in WORKFLOW_TEMPLATES.items()
        },
        "modes": {
            "setup_complete": False,
            "calibration_complete": False,
            "project_complete": False,
        },
        "notes": {
            "setup": "",
            "calibration": "",
            "project": "",
        },
    }


def load_dashboard_state(workspace_path: Path) -> dict[str, Any] | None:
    state_file = app_state_path(workspace_path)
    if not state_file.exists():
        return None
    try:
        return json.loads(state_file.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return None


def save_dashboard_state(workspace_path: Path, state: dict[str, Any]) -> dict[str, Any]:
    state_file = app_state_path(workspace_path)
    state_file.parent.mkdir(parents=True, exist_ok=True)
    state["workspace_path"] = str(workspace_path)
    state["updated_at"] = utc_now_iso()
    state_file.write_text(json.dumps(state, indent=2), encoding="utf-8")
    return state


def inspect_workspace(workspace_path: Path) -> dict[str, Any]:
    if not workspace_path.exists():
        return {
            "exists": False,
            "workspace_path": str(workspace_path),
            "error": "Workspace path does not exist.",
        }
    if not workspace_path.is_dir():
        return {
            "exists": False,
            "workspace_path": str(workspace_path),
            "error": "Workspace path is not a directory.",
        }

    saved_state = load_dashboard_state(workspace_path)
    phase = infer_workspace_phase(workspace_path, saved_state)
    existing_dirs = [name for name in safe_list_children(workspace_path) if (workspace_path / name).is_dir()]
    missing_core_dirs = [directory for directory in CORE_STOPS_DIRS if directory not in existing_dirs]
    file_counts = {directory: count_files(workspace_path / directory) for directory in CORE_STOPS_DIRS}

    return {
        "exists": True,
        "workspace_path": str(workspace_path),
        "existing_dirs": existing_dirs,
        "missing_core_dirs": missing_core_dirs,
        "file_counts": file_counts,
        "phase": phase,
        "state": saved_state,
    }


def summarize_reference_paths() -> dict[str, Any]:
    items: dict[str, Any] = {}
    for key, path in REFERENCE_PATHS.items():
        files = []
        if path.exists() and path.is_dir():
            try:
                for child in sorted(path.iterdir(), key=lambda value: value.name.lower()):
                    files.append(
                        {
                            "name": child.name,
                            "path": str(child),
                            "type": "dir" if child.is_dir() else "file",
                        }
                    )
            except OSError:
                files = []
        items[key] = {
            "path": str(path),
            "exists": path.exists(),
            "items": files[:50],
        }

    return {
        "reference_paths": items,
        "core_stops_dirs": CORE_STOPS_DIRS,
        "workflow_templates": WORKFLOW_TEMPLATES,
        "gis_tasks": GIS_TASKS,
        "mpo_options": load_mpo_options(),
        "guide_pdf_path": str(GUIDE_PDF_PATH),
    }


@lru_cache(maxsize=1)
def load_mpo_options() -> list[dict[str, str]]:
    """Parse Census MPO Codes from the STOPS user guide appendix."""
    if not GUIDE_PDF_PATH.exists():
        return []

    try:
        from pypdf import PdfReader
    except Exception:
        return []

    try:
        reader = PdfReader(str(GUIDE_PDF_PATH))
    except Exception:
        return []

    in_section = False
    current_code: str | None = None
    current_name: str = ""
    parsed: dict[str, str] = {}

    line_skip_patterns = (
        "SIMPLIFIED TRIPS-ON-PROJECT SOFTWARE",
        "Federal Transit Administration",
        "MPO",
        "Code",
        "MPO Name",
        "Area Name",
    )

    area_tail = re.compile(r",\s*[A-Z]{2}(?:[-/][A-Z]{2})*$")
    code_start = re.compile(r"^(\d{4})\s+(.+)$")

    appendix_row_pattern = re.compile(r"(?m)^\d{4}\s+[A-Za-z]")

    for page in reader.pages:
        text = page.extract_text() or ""
        if not in_section and "15.2 Census MPO Codes" in text and appendix_row_pattern.search(text):
            in_section = True
        if not in_section:
            continue
        if "15.3 CTPP 2000 Geography Types" in text:
            break

        for raw_line in text.splitlines():
            line = raw_line.strip()
            if not line:
                continue
            if line in line_skip_patterns:
                continue
            if line.isdigit():
                continue

            match = code_start.match(line)
            if match:
                if current_code and current_name:
                    best = parsed.get(current_code, "")
                    if len(current_name) > len(best):
                        parsed[current_code] = current_name.strip()
                current_code = match.group(1)
                current_name = match.group(2).strip()
                continue

            if current_code:
                if area_tail.search(line):
                    continue
                if line.startswith("15."):
                    continue
                current_name = f"{current_name} {line}".strip()

    if current_code and current_name:
        best = parsed.get(current_code, "")
        if len(current_name) > len(best):
            parsed[current_code] = current_name.strip()

    options = [{"value": code, "label": f"{code} - {name}"} for code, name in sorted(parsed.items())]
    return options


@lru_cache(maxsize=1)
def load_guide_pages() -> list[str]:
    if not GUIDE_PDF_PATH.exists():
        return []
    try:
        from pypdf import PdfReader
    except Exception:
        return []
    try:
        reader = PdfReader(str(GUIDE_PDF_PATH))
    except Exception:
        return []
    pages: list[str] = []
    for page in reader.pages:
        raw_text = page.extract_text() or ""
        text = re.sub(r"\s+", " ", raw_text).strip()
        pages.append(text)
    return pages


def select_guide_excerpt(keywords: list[str], fallback: str) -> tuple[str, int | None]:
    pages = load_guide_pages()
    if not pages:
        return fallback, None

    lowered = [keyword.lower() for keyword in keywords if keyword]
    best_index = -1
    best_score = -1
    for index, text in enumerate(pages):
        ltext = text.lower()
        score = sum(1 for keyword in lowered if keyword in ltext)
        if score > best_score:
            best_score = score
            best_index = index

    if best_index < 0 or best_score <= 0:
        return fallback, None

    source = pages[best_index]
    excerpt = source[:560].strip()
    if len(source) > 560:
        excerpt += "..."
    return excerpt, best_index + 1


def get_guide_step_context(mode: str, step_id: str) -> dict[str, Any]:
    mode_value = str(mode).strip().lower()
    step_value = str(step_id).strip().lower()
    hint = GUIDE_STEP_HINTS.get((mode_value, step_value))
    if not hint:
        hint = {
            "keywords": [mode_value, step_value],
            "fallback": "Use this step to complete the required STOPS setup actions before continuing.",
        }
    text, page = select_guide_excerpt(hint.get("keywords", []), hint.get("fallback", "Guide text unavailable."))
    return {
        "mode": mode_value,
        "step_id": step_value,
        "text": text,
        "page": page,
        "source_path": str(GUIDE_PDF_PATH),
        "source_title": "STOPS User Guide v2.53",
    }


def run_gis_process(workspace_path: Path, process_id: str, parameters: dict[str, Any]) -> dict[str, Any]:
    if process_id not in GIS_TASKS:
        raise ValueError(f"Unknown GIS process: {process_id}")

    process_meta = GIS_TASKS[process_id]
    job_id = str(uuid.uuid4())
    started_at = utc_now_iso()
    script_path = REPO_ROOT / "automation" / "processes" / f"{process_id}.ps1"

    result = {
        "job_id": job_id,
        "process_id": process_id,
        "process_title": process_meta["title"],
        "started_at": started_at,
        "workspace_path": str(workspace_path),
        "status": "stub",
        "message": "No script found for this process. Add a PowerShell script under automation/processes to automate it.",
        "stdout": "",
        "stderr": "",
    }

    if script_path.exists():
        command = [
            "powershell",
            "-NoProfile",
            "-ExecutionPolicy",
            "Bypass",
            "-File",
            str(script_path),
            str(workspace_path),
            json.dumps(parameters),
        ]
        completed = subprocess.run(
            command,
            check=False,
            text=True,
            capture_output=True,
            timeout=60 * 30,
        )
        result["stdout"] = completed.stdout.strip()
        result["stderr"] = completed.stderr.strip()
        result["status"] = "success" if completed.returncode == 0 else "failed"
        result["message"] = (
            "GIS process completed successfully."
            if completed.returncode == 0
            else "GIS process failed. Review stderr for details."
        )
    else:
        log_path = workspace_path / APP_STATE_DIR_NAME / "gis-jobs.log"
        log_path.parent.mkdir(parents=True, exist_ok=True)
        with log_path.open("a", encoding="utf-8") as handle:
            handle.write(
                json.dumps(
                    {
                        "job_id": job_id,
                        "process_id": process_id,
                        "started_at": started_at,
                        "parameters": parameters,
                    }
                )
                + "\n"
            )

    result["finished_at"] = utc_now_iso()
    return result


class DashboardHandler(SimpleHTTPRequestHandler):
    server_version = "STOPSUtilityServer/0.1"

    def __init__(self, *args: Any, **kwargs: Any) -> None:
        super().__init__(*args, directory=str(WEB_DIR), **kwargs)

    def _send_json(self, payload: dict[str, Any], status: HTTPStatus = HTTPStatus.OK) -> None:
        body = json.dumps(payload).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def _read_json_body(self) -> dict[str, Any]:
        content_length = int(self.headers.get("Content-Length", "0"))
        if content_length <= 0:
            return {}
        body = self.rfile.read(content_length)
        if not body:
            return {}
        return json.loads(body.decode("utf-8"))

    def _handle_get_api(self, path: str) -> bool:
        if path == "/api/health":
            self._send_json({"ok": True, "time": utc_now_iso()})
            return True

        if path == "/api/background-context":
            self._send_json({"ok": True, **summarize_reference_paths()})
            return True

        return False

    def _handle_post_api(self, path: str, payload: dict[str, Any]) -> bool:
        if path == "/api/pick-folder":
            start_path = payload.get("start_path", "")
            if start_path is not None and not isinstance(start_path, str):
                raise ValueError("start_path must be a string.")
            selected = pick_folder_dialog(start_path or None)
            self._send_json(
                {
                    "ok": True,
                    "selected_path": selected,
                    "cancelled": selected is None,
                }
            )
            return True

        if path == "/api/write-control-file-draft":
            workspace_path = ensure_workspace_path(payload.get("workspace_path", ""))
            draft = payload.get("draft")
            if not workspace_path.exists() or not workspace_path.is_dir():
                raise ValueError("Workspace path is not valid.")
            if not isinstance(draft, dict):
                raise ValueError("Draft must be an object.")
            output_path = write_partial_control_file(workspace_path, draft)
            self._send_json({"ok": True, "path": str(output_path)})
            return True

        if path == "/api/guide-step-context":
            mode = payload.get("mode", "")
            step_id = payload.get("step_id", "")
            if not isinstance(mode, str) or not isinstance(step_id, str):
                raise ValueError("mode and step_id must be strings.")
            context = get_guide_step_context(mode, step_id)
            self._send_json({"ok": True, "context": context})
            return True

        if path == "/api/open-guide-page":
            page = int(payload.get("page", 0) or 0)
            if page <= 0:
                raise ValueError("page must be a positive integer.")
            if not GUIDE_PDF_PATH.exists():
                raise ValueError(f"Guide PDF not found: {GUIDE_PDF_PATH}")
            guide_uri = GUIDE_PDF_PATH.resolve().as_uri()
            webbrowser.open_new_tab(f"{guide_uri}#page={page}")
            self._send_json({"ok": True, "page": page})
            return True

        if path == "/api/inspect-workspace":
            workspace_path = ensure_workspace_path(payload.get("path", ""))
            self._send_json({"ok": True, "workspace": inspect_workspace(workspace_path)})
            return True

        if path == "/api/init-workspace":
            target = ensure_workspace_path(payload.get("target_path", ""))
            baseline_str = payload.get("baseline_path") or str(REFERENCE_PATHS["stops_install"])
            baseline = ensure_workspace_path(baseline_str)
            allow_existing = bool(payload.get("allow_existing", False))

            if not baseline.exists() or not baseline.is_dir():
                raise ValueError(f"Baseline installation path not found: {baseline}")

            if target.exists() and any(target.iterdir()) and not allow_existing:
                raise ValueError("Target path exists and is not empty. Enable allow_existing to merge.")

            target.mkdir(parents=True, exist_ok=True)
            shutil.copytree(baseline, target, dirs_exist_ok=True)
            saved_state = save_dashboard_state(target, default_dashboard_state(target))
            self._send_json(
                {
                    "ok": True,
                    "message": "Workspace initialized from baseline STOPS installation.",
                    "workspace": inspect_workspace(target),
                    "state": saved_state,
                }
            )
            return True

        if path == "/api/load-state":
            workspace_path = ensure_workspace_path(payload.get("workspace_path", ""))
            state = load_dashboard_state(workspace_path)
            if state is None:
                state = save_dashboard_state(workspace_path, default_dashboard_state(workspace_path))
            self._send_json({"ok": True, "state": state})
            return True

        if path == "/api/save-state":
            workspace_path = ensure_workspace_path(payload.get("workspace_path", ""))
            state = payload.get("state")
            if not isinstance(state, dict):
                raise ValueError("State payload must be an object.")
            saved = save_dashboard_state(workspace_path, state)
            self._send_json({"ok": True, "state": saved})
            return True

        if path == "/api/run-gis-process":
            workspace_path = ensure_workspace_path(payload.get("workspace_path", ""))
            process_id = str(payload.get("process_id", "")).strip()
            parameters = payload.get("parameters", {})
            if not isinstance(parameters, dict):
                parameters = {}
            if not workspace_path.exists() or not workspace_path.is_dir():
                raise ValueError("Workspace path is not valid for GIS execution.")
            result = run_gis_process(workspace_path, process_id, parameters)
            self._send_json({"ok": True, "result": result})
            return True

        if path == "/api/open-path":
            path_value = ensure_workspace_path(payload.get("path", ""))
            if not path_value.exists():
                raise ValueError("Path does not exist.")
            if sys.platform.startswith("win"):
                os.startfile(path_value)  # type: ignore[attr-defined]
            else:
                subprocess.run(["xdg-open", str(path_value)], check=False)
            self._send_json({"ok": True, "opened": str(path_value)})
            return True

        return False

    def do_GET(self) -> None:  # noqa: N802
        parsed = urlparse(self.path)
        if parsed.path.startswith("/api/"):
            try:
                if self._handle_get_api(parsed.path):
                    return
                self._send_json({"ok": False, "error": "Not Found"}, status=HTTPStatus.NOT_FOUND)
            except ValueError as exc:
                self._send_json({"ok": False, "error": str(exc)}, status=HTTPStatus.BAD_REQUEST)
            except Exception as exc:  # pragma: no cover
                self._send_json({"ok": False, "error": f"Internal error: {exc}"}, status=HTTPStatus.INTERNAL_SERVER_ERROR)
            return

        if parsed.path == "/":
            self.path = "/index.html"
        super().do_GET()

    def do_POST(self) -> None:  # noqa: N802
        parsed = urlparse(self.path)
        if not parsed.path.startswith("/api/"):
            self._send_json({"ok": False, "error": "Not Found"}, status=HTTPStatus.NOT_FOUND)
            return

        try:
            payload = self._read_json_body()
            if self._handle_post_api(parsed.path, payload):
                return
            self._send_json({"ok": False, "error": "Not Found"}, status=HTTPStatus.NOT_FOUND)
        except json.JSONDecodeError:
            self._send_json({"ok": False, "error": "Request body must be valid JSON."}, status=HTTPStatus.BAD_REQUEST)
        except ValueError as exc:
            self._send_json({"ok": False, "error": str(exc)}, status=HTTPStatus.BAD_REQUEST)
        except Exception as exc:  # pragma: no cover
            self._send_json({"ok": False, "error": f"Internal error: {exc}"}, status=HTTPStatus.INTERNAL_SERVER_ERROR)


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Run the STOPS Utility dashboard.")
    parser.add_argument("--host", default="127.0.0.1", help="Host to bind (default: 127.0.0.1)")
    parser.add_argument("--port", default=8710, type=int, help="Port to bind (default: 8710)")
    return parser.parse_args()


def main() -> None:
    args = parse_args()
    if not WEB_DIR.exists():
        raise SystemExit(f"Web directory not found: {WEB_DIR}")

    server = ThreadingHTTPServer((args.host, args.port), DashboardHandler)
    url = f"http://{args.host}:{args.port}"
    print(f"STOPS Utility dashboard is running at {url}")
    print("Press Ctrl+C to stop.")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()
        print("\nServer stopped.")


if __name__ == "__main__":
    main()
