// Fixed user-facing wording of the assembly guide, the diagnosis and the run.
// Kept in one place so the strings stay exactly as the screens use them.

// The dock's diagnosis button by where the diagnosis stands (testStanding):
// nothing passed yet, running, stopped with some passes, every device passed
// (the button clears the results), or only inputs left after a pin fix.
export const TEST_LABELS = {run: '진단 실행', stop: '진단 중지', resume: '진단 이어하기', reset: '진단 초기화', restart: '진단 재시작'};
export const TEST_DONE_TOAST = '진단이 완료되었습니다.';
// Told once, when the outputs are done and the inputs come next.
export const OUTPUTS_DONE_TOAST = '출력장치 진단이 끝났습니다. 깜빡이는 입력장치를 안내에 따라 작동해 주세요.';
// Over the camera while a diagnosis runs.
export const TEST_VIEW_NOTE = '진단 중에는 회로 전체가 화면 안에 보이도록 유지합니다.';
// The circuit's dock button that opens the program stage; while the circuit's
// code runs, or once every device passed, it says where it goes back to.
export const CAM_CHECK_LABEL = '조립한 회로 점검하기';
export const CAM_BACK_LABEL = '프로그래밍으로 돌아가기';
// The on-air mark right of the dock while the circuit's code runs.
export const RUNNING_LABEL = '실행 중';
// What the user does for each device while it is the one being diagnosed
// (the tooltip beside its camera box, and the card).
export const DEVICE_HOW = {
  pushbutton: '스위치를 1회 누른 뒤 떼면 진단이 완료됩니다.',
  'tilt-switch': '부품을 1회 기울였다가 원래대로 세우면 진단이 완료됩니다.',
  potentiometer: '노브를 양 끝까지 돌리면 진단이 완료됩니다.',
  ldr: '센서를 손으로 가렸다가 떼면 진단이 완료됩니다.',
  phototransistor: '센서를 손으로 가렸다가 떼면 진단이 완료됩니다.',
  tmp36: '센서를 실온에 그대로 두면 진단이 완료됩니다.',
  led: 'LED가 카메라 화면에 보이도록 두면 진단이 완료됩니다.',
  fade: 'LED가 카메라 화면에 보이도록 두면 진단이 완료됩니다.',
  rgb: 'RGB LED가 카메라 화면에 보이도록 두면 진단이 완료됩니다.',
  tone: '부저 소리를 듣고 예를 누르면 진단이 완료됩니다.',
  servo: '서보가 회전하는 것을 보고 예를 누르면 진단이 완료됩니다.',
};
export const howOf = dt => !dt.kind ? '' : dt.pwm ? DEVICE_HOW.fade : DEVICE_HOW[dt.type] || DEVICE_HOW[dt.kind] || '';
// The confirm dialog of 진단 초기화.
export const RESET_CONFIRM = ['진단 결과를 모두 지웁니다.', '다시 진단을 마칠 때까지 동작 코드를 실행할 수 없습니다.'];
// The LED failure popup's fallback when the cause AI gives no answer.
export const LED_FAIL_COPY = {title: 'LED 진단 실패', text: ['카메라가 LED의 점멸을 확인하지 못했습니다.', '실제 LED 상태를 선택합니다.'], fail: '깜빡이지 않음', pass: '깜빡임'};
// The 해결 방법 dialog for a board that stopped answering.
export const HELP_STEPS = ['Arduino IDE 등 포트 사용 프로그램 종료', 'USB 케이블 분리 후 재연결', '포트 새로고침 후 진단 시작'];
// The first time a range (최소/최대) shows on a sensor's graph.
export const TUNE_HINT = ['주황색 선을 위아래로 끌어 인식 범위의 최소와 최대를 바꿀 수 있습니다.', '바꾼 뒤 동작 업데이트를 누르면 코드에도 저장됩니다.'];
