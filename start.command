#!/bin/zsh
# Double-click (macOS) to start CircuitPrompter; the browser opens by itself.
cd -- "$(dirname "$0")" || exit 1
exec python3 -B -m circuit_prompter
