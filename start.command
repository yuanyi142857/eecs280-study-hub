#!/bin/zsh
# Double-click in Finder to start the EECS 280 Study Hub.
cd "$(dirname "$0")" && exec python3 eecs280_study_hub.py "$@"
