#!/bin/bash
TITLE="${1:-JARVIS}"
MESSAGE="${2:-Reminder}"
osascript -e "display notification \"$MESSAGE\" with title \"$TITLE\" sound name \"Ping\""
