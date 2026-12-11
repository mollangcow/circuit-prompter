#!/bin/sh
# One-time setup on macOS: arduino-cli in ./bin, the UNO R3 and UNO R4 WiFi cores, and the Servo library.
set -e
cd "$(dirname "$0")/.."

if ! command -v python3 >/dev/null 2>&1; then
  echo "python3가 필요합니다. 터미널에서 'xcode-select --install'로 설치한 뒤 다시 실행해 주세요."
  exit 1
fi

if [ -x bin/arduino-cli ]; then
  CLI=bin/arduino-cli
elif command -v arduino-cli >/dev/null 2>&1; then
  CLI=$(command -v arduino-cli)
else
  echo "arduino-cli를 bin/ 폴더에 설치합니다."
  mkdir -p bin
  curl -fsSL https://raw.githubusercontent.com/arduino/arduino-cli/master/install.sh | BINDIR="$PWD/bin" sh
  CLI=bin/arduino-cli
fi

echo "보드 코어를 설치합니다. 처음에는 몇 분 걸릴 수 있습니다."
"$CLI" core update-index
"$CLI" core install arduino:avr arduino:renesas_uno
"$CLI" lib install Servo

echo "설치를 마쳤습니다. start.command를 더블클릭하거나 'python3 -m circuit_prompter'로 실행해 주세요."
