// The three tutorials, each a paged card: the tool flow (first visit), assembly
// basics (first time the assembly steps show) and diagnosis (first time the
// camera panel opens). Each page: a title, one sentence, one picture.
import {FLOW_ART, ASSEMBLY_PAGES, DIAGNOSIS_ART} from './art.js';

const FLOW = [
  ['회로 계획', '만들고 싶은 동작을 입력하고 질문 카드에 답하면 회로도가 만들어집니다.'],
  ['조립', '단계별 회로도를 보며 부품과 점퍼선을 브레드보드에 꽂습니다.'],
  ['동작 진단', '휴대폰 카메라로 회로를 비추고 부품마다 작동하는지 확인합니다.'],
  ['동작 코드 실행', '진단을 마치면 동작 코드를 보드에 업로드합니다. 회로가 계획한 대로 작동합니다.'],
];

const DIAGNOSIS = [
  ['휴대폰 연결', 'QR 코드로 휴대폰 카메라를 연결합니다. 컴퓨터와 같은 Wi-Fi를 사용합니다.'],
  ['부품 스캔', '휴대폰 카메라로 회로를 비춰 입출력장치를 찾습니다.'],
  ['출력장치 진단', 'AI가 카메라 영상으로 출력장치를 진단합니다.'],
  ['입력장치 진단', '안내에 따라 입력장치를 직접 작동합니다.'],
  ['동작 코드 실행', '모든 부품 진단이 끝나면 코드를 실행합니다.'],
  ['기준값 조정', '동작이 기대와 다르면 측정값 그래프에서 기준값을 조정합니다.'],
];

const withArt = (steps, art) => steps.map(([title, text], i) => ({title, text, art: art[i]}));

export const TUTORIALS = {
  flow: {pages: withArt(FLOW, FLOW_ART), last: '시작하기'},
  assembly: {pages: ASSEMBLY_PAGES, last: '확인'},
  diagnosis: {pages: withArt(DIAGNOSIS, DIAGNOSIS_ART), last: '확인'},
};
