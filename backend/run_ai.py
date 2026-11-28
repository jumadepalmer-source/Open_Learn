#!/usr/bin/env python3
"""Executable AI entry point, including when called outside the repository root."""
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from backend.ai_engine.main import run

if __name__ == "__main__":
    run()
