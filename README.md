# CircuitPrompter

피지컬 컴퓨팅을 처음 배우는 초보자가 AI와 함께 아두이노 회로를 계획하고, 조립하고, 진단하고, 실행하도록 돕는 웹 앱입니다. 사용자의 컴퓨터에서 실행하며, 회로 계획부터 동작 코드 실행까지 한 화면에서 진행합니다.

![회로도 화면](docs/images/design.png)

## 무엇을 하나요

1. **회로 계획:** 만들고 싶은 동작을 입력하고 질문 카드에 답하면, 회로 계획과 회로도, 동작 코드가 만들어집니다.
2. **조립:** 단계별 회로도를 보며 부품과 점퍼선을 브레드보드에 꽂습니다.
3. **동작 진단:** 휴대폰 카메라로 회로를 비추고, 부품마다 작동하는지 확인합니다. 부품이 계획과 다른 핀에 연결되어 있으면 회로도와 코드의 핀 번호를 실제 연결에 맞게 바꿀 수 있습니다.
4. **동작 코드 실행:** 동작 코드를 보드에 업로드합니다. 동작이 기대와 다르면 측정값 그래프에서 기준값을 조정합니다.

처음 접속할 때와 조립, 진단을 처음 시작할 때 사용 방법을 안내하는 튜토리얼이 나타납니다. 프로젝트 목록의 **사용 순서 보기**로 언제든 다시 볼 수 있습니다.

| 질문 카드 | 단계별 조립 안내 |
| --- | --- |
| ![질문 카드](docs/images/planning.png) | ![조립 안내](docs/images/assembly.png) |

## 준비물

- macOS 컴퓨터와 Chrome 브라우저 (Windows에서는 확인하지 않았습니다)
- Arduino UNO R3 또는 Arduino UNO R4 WiFi, USB 케이블
- 브레드보드와 부품 (아두이노 스타터 키트에 포함된 부품을 지원합니다)
- 휴대폰 (컴퓨터와 같은 Wi-Fi에 연결)
- Gemini API 키 ([Google AI Studio](https://aistudio.google.com/apikey)에서 발급)

## 설치

1. 이 저장소를 내려받습니다. GitHub의 **Code → Download ZIP**으로 받아 압축을 풀거나, 터미널에서 다음 명령을 실행합니다.

   ```bash
   git clone https://github.com/mollangcow/circuit-prompter.git
   ```

2. 터미널에서 내려받은 폴더로 이동한 뒤 설치 스크립트를 실행합니다. arduino-cli와 두 보드의 코어, Servo 라이브러리를 설치합니다. 처음에는 내려받을 파일이 많아 몇 분 걸립니다.

   ```bash
   sh scripts/setup.sh
   ```

   python3가 없다는 안내가 나오면 `xcode-select --install`로 개발 도구를 설치한 뒤 다시 실행합니다.

## 실행

1. 폴더의 `start.command`를 두 번 누릅니다. 처음에 '확인되지 않은 개발자' 경고가 나오면 파일을 Control 키와 함께 클릭하고 **열기**를 고릅니다. 터미널에서 실행하려면 다음 명령을 씁니다.

   ```bash
   python3 -m circuit_prompter
   ```

2. 브라우저에 `http://127.0.0.1:8085`가 열립니다. 열리지 않으면 Chrome에서 이 주소를 직접 엽니다.
3. 오른쪽 위 **설정**에서 Gemini API 키와 모델명을 입력하고 저장합니다. 모델명은 기본값(`gemini-3.8-flash`)을 그대로 써도 됩니다.
4. 보드를 USB로 연결하고, 새 프로젝트를 만들어 시작합니다.

앱을 끝내려면 터미널 창에서 `Ctrl + C`를 누르거나 창을 닫습니다.

## 휴대폰 카메라 연결

동작 진단에서 **휴대폰 카메라 연결**을 누르면 QR 코드가 나타납니다.

1. 휴대폰과 컴퓨터를 같은 Wi-Fi에 연결합니다.
2. 휴대폰 카메라로 QR 코드를 찍어 링크를 엽니다.
3. 처음 열 때 인증서 경고가 나타납니다. 앱을 실행한 컴퓨터에서 CircuitPrompter가 만든 인증서이므로, 경고 화면의 '고급' 또는 '자세한 정보 보기'를 눌러 계속 진행합니다.
4. 카메라 사용을 허용합니다.

처음 연결할 때 macOS가 python3의 들어오는 연결을 허용할지 물으면 허용합니다. 학교나 회사 Wi-Fi처럼 기기끼리의 연결을 막는 곳에서는 휴대폰이 연결되지 않습니다. 이때는 휴대폰의 개인용 핫스팟을 켜고 컴퓨터를 그 핫스팟에 연결합니다.

## 데이터와 개인정보

- 프로젝트와 대화 기록, 회로 사진은 앱을 사용하는 브라우저에만 저장됩니다.
- API 키와 모델명도 앱을 사용하는 브라우저에만 저장됩니다. AI 요청을 보낼 때마다 앱을 실행한 컴퓨터의 앱 서버를 거쳐 Google Gemini로 전달되며, 앱 서버는 키를 따로 저장하지 않습니다.
- 휴대폰 카메라 영상은 앱을 실행한 컴퓨터의 앱 서버로만 전송되며, 회로를 인식하고 진단할 때 사진 일부가 Gemini로 전달됩니다.

## 지원 범위

- 보드: Arduino UNO R3, Arduino UNO R4 WiFi
- 부품: 아두이노 스타터 키트에 포함된 입출력장치(LED, RGB LED, 택트 스위치, 가변저항, 조도센서, 온도센서, 피에조 부저, 서보모터 등). 회로 계획에는 등록된 부품만 쓸 수 있습니다.
- 동작 진단의 카메라 판별은 단색 LED의 점등 여부를 중심으로 합니다.

## 개발자를 위한 안내

```
circuit_prompter/   로컬 서버 (Python 표준 라이브러리, pySerial 포함)
public/             브라우저가 불러오는 파일 (빌드 과정 없는 ES 모듈)
  js/domain/        화면과 무관한 계산 (회로 배치, 진단 판정, 코드 생성 보조)
  js/plan/          회로 계획, 회로도, 배치 편집
  js/assembly/      조립 안내, 동작 진단, 실행
  js/camera/        카메라, 부품 인식, 휴대폰 연결
  js/chat/          대화 패널
  js/tutorial/      튜토리얼
tests/              서버 테스트(unittest)와 화면 밖 계산 테스트(node:test)
```

테스트:

```bash
python3 -B -m unittest discover -s tests/server -t .
```

```bash
node --test tests/web/*.test.mjs
```

API 키 없이 화면을 확인하려면 AI 대신 정해진 응답을 돌려주는 시험용 서버를 씁니다. 이 서버는 보드에 업로드하지 않습니다.

```bash
python3 -B tests/ui_fixture_server.py --port 8096
```

## 연구

이 앱은 다음 연구의 일부로 만들었습니다.

- 학위논문: 피지컬 컴퓨팅 초보자를 위한 프로토타이핑 지원 도구의 인터랙션 디자인 연구: 인간-AI 회로 상태 공유를 중심으로. 서울과학기술대학교.
- Kim, S., & Kim, W. (2026). Development of an LLM-based physical computing programming tool through camera-based synchronization. *Archives of Design Research*, 39(4), 71–92. https://doi.org/10.15187/adr.2026.11.39.4.71

## 라이선스

MIT 라이선스로 공개합니다. 자세한 내용은 [LICENSE](LICENSE)를 보세요. `circuit_prompter/vendor/serial`의 pySerial은 BSD-3-Clause 라이선스를 따릅니다.

---

## English summary

CircuitPrompter is a local web app that helps physical computing novices build Arduino circuits with an AI: describe the behaviour you want and answer question cards to get a circuit plan, wiring diagram and code; assemble the breadboard step by step; check each part with your phone camera; then upload and run the code, tuning sensor thresholds on a live graph.

Requirements: macOS with Chrome (Windows is untested), Arduino UNO R3 or UNO R4 WiFi, starter-kit parts, a phone on the same Wi-Fi, and a Gemini API key. Install with `sh scripts/setup.sh`, run with `python3 -m circuit_prompter`, then enter your API key in 설정 (Settings). The UI is in Korean. MIT licensed.
