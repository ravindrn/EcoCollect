
import os
from pathlib import Path
from dotenv import load_dotenv


# ==========================================
# PROJECT CONFIGURATION
# ==========================================

BASE_DIR = Path(__file__).resolve().parent
ENV_PATH = BASE_DIR / ".env"

# Preserve explicitly supplied environment variables.
load_dotenv(dotenv_path=ENV_PATH, override=False)


# ==========================================
# APPLICATION MODE
# ==========================================

APP_MODE = os.getenv(
    "APP_MODE",
    "prototype"
).strip().lower()

if APP_MODE not in {"prototype", "production"}:
    raise ValueError(
        "APP_MODE must be 'prototype' or 'production'"
    )


# ==========================================
# DATA FRESHNESS CONFIGURATION
# ==========================================

MAX_MISSING_WORKING_DAYS = 1
