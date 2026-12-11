// The planning chat pipeline: a message gets a short streamed reply, then the
// choice cards or the circuit are prepared in the background; 회로도 생성
// approves the circuit; pin changes found by the diagnosis are applied; step
// questions and upload failures are answered in the chat.
import {resolveDetailResult, behaviorOnlyChange, applyBehaviorChange, pinMoves, canPrepareCircuit, acceptDraft, canReviewProposal} from '../domain/planning.mjs';
import {PIN_QUESTION, PIN_MOVE, PIN_KEEP, PIN_KEEP_MESSAGE, movedDevices, pinMoveCard} from '../domain/pin-move.mjs';
import {reviewSignature, builtMarks} from '../domain/review-changes.mjs';
import {recordButtonSelection} from '../domain/button-configuration.mjs';
import {recordRgbPinSelection} from '../domain/rgb-module-pins.mjs';
import {recordLedColorSelection, namedLedColors} from '../domain/led-colors.mjs';
import {selectedLayout} from '../domain/layout-preference.mjs';
import {applyWireEdits} from '../domain/layout-drag.mjs';
import {matchBoardPin} from '../domain/pin-assignment.mjs';
import {displayName, josa} from '../domain/assembly-stages.mjs';
import {deferBoardChoice, plainIdeas, openQuestions, boardOfFqbn} from '../domain/choices.mjs';
import {generalSchema, generateGeneralPlan, planPlacements} from '../domain/general-plan.mjs';
import {CONNECTION_LAYOUT_VERSION} from '../domain/connection-placement.mjs';
import {codeSignature, patchCodePins, carryDiagnosis} from '../domain/run-code.mjs';
import {dropPointers} from '../domain/reply-style.mjs';
import {namedParts} from '../domain/named-parts.mjs';
import {assemblyCurrent, keepAssembly} from '../domain/assembly-state.mjs';
import {request} from '../domain/api.mjs';
import {TEST_LABELS} from '../assembly/index.js';
import {showPlanningStatus, showChoiceLoading} from './chat-status.js';
import {prepareDraftLayout} from './workers.js';
import {chatReplyPrompt, detailsPrompt, stepPrompt, uploadFailurePrompt} from './prompts.js';
import {sameBuild, selectedBreadboard} from './layout-rules.js';
import {ro} from './labels.js';

const EMPTY_REPLY = '답변이 비어 있습니다. 다시 요청해 주세요.';
const STOPPED_REPLY = '답변 생성이 중단됐습니다. 다시 보내 주세요.';

export function createController(ctx, {ai, askText}) {
  const {app} = ctx;
  const history = () => ctx.$('chat-history');
  const messages = () => app.project()?.chatMessages || [];
  const recent = (from, to, max) => messages().slice(from, to).map(m => ({role: m.role, text: String(m.text || '').slice(-max)}));

  // The photo shown was taken of this circuit; the assembly was built of it.
  const stampShot = s => { if (s?.plan && !s.shotPlan && app.camera?.snapshot()) s.shotPlan = reviewSignature(s.plan); };
  const stampBuilt = s => { if (s?.plan && s.assemblyStarted) s.builtPlan = builtMarks(s.plan); };

  // Lets the browser paint the waiting bubble before any request work.
  const painted = () => new Promise(resolve => requestAnimationFrame(() => setTimeout(resolve, 0)));

  // A plain-text reply streamed into a new AI bubble; the circuit is untouched.
  async function answer(prompt) {
    const projectId = ctx.projectId();
    const reply = app.chat.beginReply();
    const controller = ctx.chatController = new AbortController();
    ctx.render();
    let streamed = '';
    try {
      await painted();
      const result = await askText(typeof prompt === 'function' ? prompt() : prompt, value => {
        if (ctx.projectId() === projectId) { streamed = value; reply.update(value); }
      }, {signal: controller.signal});
      if (ctx.projectId() !== projectId) return null;
      if (typeof result.message !== 'string' || !result.message.trim()) throw new Error(EMPTY_REPLY);
      reply.finish(result.message);
      return result.message;
    } catch (e) {
      if (ctx.projectId() === projectId) {
        if (streamed) reply.finish(streamed); else reply.remove();
        app.toast(e.name === 'AbortError' ? STOPPED_REPLY : e.message);
      } else reply.remove();
      return null;
    } finally {
      if (ctx.chatController === controller) ctx.chatController = null;
      ctx.render();
    }
  }

  // ---- The chat message ----

  async function chat(text, context = {}) {
    if (ctx.busy || ctx.chatController) throw new Error('진행 중인 작업이 끝나면 요청해 주세요.');
    const step = ctx.attachedStep();
    if (step) return askStep(text, step.stage);
    ctx.detailsController?.abort();
    ctx.layoutEdit = null;
    const s = ctx.assertProject(), projectId = ctx.projectId();
    const answers = context?.clarificationAnswers;
    s.layoutPreference = selectedLayout(answers) || s.layoutPreference;
    recordButtonSelection(s, answers);
    recordRgbPinSelection(s, answers);
    recordLedColorSelection(s, answers);
    app.chat.say('user', text);
    delete s.detailRequest;
    // The 핀 변경 card is applied or dropped here, without asking the AI (기타 goes on to it).
    const pinAnswer = s.pinMove && answers?.find(a => a.question === PIN_QUESTION);
    if (pinAnswer && [PIN_MOVE, PIN_KEEP].includes(pinAnswer.optionId)) {
      const move = s.pinMove;
      delete s.pinMove;
      s.choices = []; s.choiceAnswers = {}; s.choiceIndex = 0; s.proposal = null; s.pendingIntent = null;
      if (pinAnswer.optionId === PIN_MOVE) {
        s.pendingCircuit = move.circuit;
        s.circuitDraft = structuredClone(move.circuit);
        s.preparedCircuitPlan = move.plan;
        s.preparedCircuitKey = JSON.stringify(move.circuit);
        // Remembered so a later failed diagnosis can suspect a wire still on the old pin.
        s.pinMoves = [...(s.pinMoves || []), ...move.devices.map(d => ({id: d.id, from: d.from, to: d.to, at: Date.now()}))].slice(-12);
        s.preparedWireEdits = move.edits;
        approveGeneral(true);
      } else {
        s.circuitDraft = structuredClone(s.approvedCircuit);
        app.chat.say('assistant', PIN_KEEP_MESSAGE);
      }
      ctx.save();
      ctx.render();
      return;
    }
    delete s.pinMove;
    Object.assign(s, {pendingCircuit: null, preparedCircuitPlan: null, preparedCircuitKey: null, draftRecovery: false, pendingIntent: null, proposal: null,
      choices: [], choiceAnswers: {}, choiceIndex: 0, choicesCollapsed: false, choicesDismissed: false, reviewEditing: false, reviewingApproved: false});
    const reply = await answer(() => chatReplyPrompt({s, text, context, history: recent(-16, undefined, 3000)}));
    // The cards are prepared after the reply; the next chat turn is not held for them.
    if (reply != null && ctx.projectId() === projectId) void prepareCircuitDetails(s, text, reply, context, projectId);
  }

  // ---- Choice cards or the circuit ----

  // A known Arduino on USB settles the board, so it is not asked.
  async function connectedBoard() {
    try {
      const {ports = []} = await request('/api/ports', null, {timeout: 1500});
      for (const p of ports) { const board = boardOfFqbn(p.fqbn); if (board) return board; }
    } catch { /* no server list: no board */ }
    return '';
  }

  async function prepareCircuitDetails(s, text, reply, context, projectId) {
    const controller = new AbortController();
    ctx.detailsController = controller;
    s.detailRequest = {text, answer: reply, context: context || {}};
    ctx.save();
    ctx.render();
    const choiceLoading = showChoiceLoading(history());
    let loading;
    controller.signal.addEventListener('abort', () => { choiceLoading.remove(); loading?.remove(); }, {once: true});
    const current = () => !controller.signal.aborted && ctx.projectId() === projectId && ctx.detailsController === controller;
    try {
      const connected = await connectedBoard();
      const prompt = detailsPrompt({s, text, answer: reply, context, connected, chatMessages: messages()});
      let result = await resolveDetailResult(feedback => ai(prompt + (feedback ? '\n' + feedback : ''), generalSchema, [], controller.signal, {stream: true, thinking: 'low'}), s,
        {signal: controller.signal, named: namedParts(messages()), ledColorsNamed: namedLedColors(messages()), onRepair: () => {}});
      result = plainIdeas(deferBoardChoice(result, connected));
      if (connected && result.circuit) result.circuit.board = connected;
      if (!current()) { choiceLoading.remove(); loading?.remove(); return; }
      let preparation;
      if (result.circuit) result.circuit.breadboardProfile = selectedBreadboard(s);
      // The approved circuit with the same parts, connections and behaviour is no change, at any stage: the answer stands alone.
      const sameParts = !!(s.plan && s.approvedCircuit && canPrepareCircuit(result) && behaviorOnlyChange(s.approvedCircuit, result.circuit));
      if (sameParts && String(result.circuit.behavior || '').trim() === String(s.approvedCircuit.behavior || '').trim()) {
        choiceLoading.remove({animate: false});
        delete s.detailRequest;
        ctx.save();
        return;
      }
      // Only the behaviour changed while the circuit is being built (assembly
      // finished or under way): circuit, assembly and diagnosis stay; the code is made again.
      if (sameParts && (s.assemblyStarted || assemblyCurrent(s))) {
        choiceLoading.remove({animate: false});
        applyBehaviorChange(s, result.circuit);
        delete s.detailRequest;
        ctx.save();
        ctx.views.updateRun?.();
        return;
      }
      // Only pins move: the parts stay where they are (moves and wire edits
      // too); only the wires to the moved pins change. A built board is asked first.
      let kept = null;
      if (s.plan && s.approvedCircuit && canPrepareCircuit(result) && pinMoves(s.approvedCircuit, result.circuit)) {
        try {
          const made = applyWireEdits(generateGeneralPlan(result.circuit, (s.plan.revision || 0) + 1, planPlacements(s.plan)), s.wireEdits || []);
          kept = {plan: made.plan, edits: made.edits};
        } catch (e) { console.warn('pin move kept no layout', e); }
        const devices = kept ? movedDevices(s.plan, kept.plan) : [];
        if (kept && s.assemblyStarted && devices.length) {
          choiceLoading.remove({animate: false});
          s.pinMove = {circuit: result.circuit, plan: kept.plan, edits: kept.edits, devices};
          const card = pinMoveCard(devices);
          acceptDraft(s, {choices: [card], questions: [card.question], readyForApproval: false}, text, null);
          delete s.detailRequest;
          ctx.save();
          return;
        }
      }
      choiceLoading.remove({animate: !canPrepareCircuit(result)});
      if (kept && canPrepareCircuit(result)) preparation = {plan: kept.plan, wireEdits: kept.edits};
      else if (canPrepareCircuit(result)) {
        s.layoutAttemptVersion = CONNECTION_LAYOUT_VERSION;
        loading = showPlanningStatus(history());
        try {
          const plan = await prepareDraftLayout(result.circuit, {revision: (s.plan?.revision || 0) + 1, signal: controller.signal, onAttempt: n => { if (current()) loading.update(n); }});
          preparation = {plan};
        } catch (error) {
          if (error.name === 'AbortError') throw error;
          preparation = {error};
        }
      }
      if (!current()) { loading?.remove(); return; }
      acceptDraft(s, result, text, preparation);
      delete s.detailRequest;
      // Questions without options are asked in the chat (the user types the answer);
      // with cards on screen they wait for the next turn.
      const open = s.choices?.length ? [] : openQuestions(result.choices, result.questions);
      if (open.length) app.chat.say('assistant', open.join('\n') + '\n\n답은 아래 입력창에 적어 주세요.');
      loading?.remove({animate: true});
      if (s.draftError) app.toast(s.draftError + ' 부품과 동작 구성은 그대로 보관했습니다.');
    } catch (e) {
      choiceLoading.remove();
      loading?.remove();
      if (current()) {
        s.detailRequest.error = e.message;
        app.toast('선택 카드 준비를 마치지 못했습니다. 다시 준비 버튼으로 이어갈 수 있습니다.');
      }
    } finally {
      const mine = ctx.detailsController === controller;
      if (mine) ctx.detailsController = null;
      ctx.render();
      // With no card, review or button below it, sentences pointing below go
      // (a reply made only of them stays as it is).
      if (mine && ctx.projectId() === projectId && !(s.choices?.length || canReviewProposal(s) || s.reviewingApproved || document.querySelector('#cp2-detail-recovery')))
        app.chat.compactLatestReply(t => dropPointers(t) || t);
    }
  }

  // A saved circuit whose layout was never made (or made by an older engine) is laid out again.
  async function recoverSavedLayout(s, projectId) {
    const controller = new AbortController();
    ctx.detailsController = controller;
    s.layoutAttemptVersion = CONNECTION_LAYOUT_VERSION;
    ctx.save();
    const loading = showPlanningStatus(history());
    const circuit = {...structuredClone(s.circuitDraft), breadboardProfile: selectedBreadboard(s)};
    const current = () => !controller.signal.aborted && ctx.projectId() === projectId && ctx.detailsController === controller;
    controller.signal.addEventListener('abort', () => loading.remove(), {once: true});
    try {
      const plan = await prepareDraftLayout(circuit, {revision: (s.plan?.revision || 0) + 1, signal: controller.signal, onAttempt: n => { if (current()) loading.update(n); }});
      if (!current()) return;
      acceptDraft(s, {circuit, readyForApproval: true, choices: [], questions: []}, s.request, {plan});
      ctx.save();
    } catch (e) {
      if (current()) {
        s.draftError = e.message;
        s.draftFailureCode = e.code || 'LAYOUT_WORKER_FAILED';
        ctx.save();
        app.toast(e.message + ' 부품과 동작 구성은 그대로 보관했습니다.');
      }
    } finally {
      loading.remove({animate: current()});
      if (ctx.detailsController === controller) ctx.detailsController = null;
      ctx.render();
    }
  }

  // The current circuit laid out again on another breadboard profile (used to
  // move circuits saved on the 830-hole board to the 400-hole one).
  async function changeBreadboard(id) {
    if (ctx.busy || ctx.chatController) throw new Error('진행 중인 작업이 끝난 뒤 규격을 변경해 주세요.');
    ctx.detailsController?.abort();
    ctx.layoutEdit = null;
    const s = ctx.state(), projectId = ctx.projectId();
    if (!s) return;
    const source = s.pendingCircuit || s.approvedCircuit || s.circuitDraft;
    if (!source || s.choices?.length || s.proposal?.questions?.length || (!s.pendingCircuit && !s.approvedCircuit && !s.draftFailureCode?.startsWith('LAYOUT_'))) {
      s.breadboardProfile = id;
      if (s.circuitDraft) s.circuitDraft = {...s.circuitDraft, breadboardProfile: id};
      ctx.save();
      ctx.render();
      return;
    }
    const controller = new AbortController();
    ctx.detailsController = controller;
    const loading = showPlanningStatus(history()), draft = {...structuredClone(source), breadboardProfile: id};
    try {
      const plan = await prepareDraftLayout(draft, {revision: (s.plan?.revision || 0) + 1, signal: controller.signal, onAttempt: n => loading.update(n)});
      if (controller.signal.aborted || ctx.projectId() !== projectId) throw new DOMException('취소', 'AbortError');
      s.breadboardProfile = id; s.circuitDraft = draft; s.wireEdits = null; s.layoutAttemptVersion = CONNECTION_LAYOUT_VERSION;
      if (s.plan && s.approvedCircuit && !s.pendingCircuit) {
        Object.assign(s, {plan, approvedCircuit: draft, layoutPositions: planPlacements(plan), layoutSelection: '', layoutConfirmedPlanId: null, review: null,
          regions: {}, intentUploaded: false, assemblyStarted: false, workspaceView: 'guide', draftError: null, draftFailureCode: null});
        app.parts.register(plan, {});
      } else acceptDraft(s, {circuit: draft, readyForApproval: true, choices: [], questions: []}, s.request, {plan});
      ctx.save();
    } finally {
      loading.remove();
      if (ctx.detailsController === controller) ctx.detailsController = null;
      ctx.render();
    }
  }

  // ---- 회로도 생성 ----

  function approveGeneral(confirmed = false) {
    const s = ctx.assertProject();
    if (s.reviewEditing) throw new Error('기능 수정을 마치거나 닫은 뒤 회로도를 만들 수 있습니다.');
    if (!s.plan && !canReviewProposal(s)) throw new Error('회로 계획 확인을 먼저 마쳐 주세요.');
    if ((app.parts?.list() || []).some(c => !c.planId)) throw new Error('기존 회로를 유지하려면 새 프로젝트에서 회로도를 생성해 주세요.');
    if (!confirmed) throw new Error('회로 계획을 확인한 뒤 회로도 생성을 눌러 주세요.');
    ctx.views.keepPlanCard?.(s);
    stampShot(s);
    stampBuilt(s);
    const draft = s.pendingCircuit || s.approvedCircuit, old = s.plan, oldAssembly = assemblyCurrent(s) ? s.assembly : null;
    const prepared = s.preparedCircuitPlan && s.preparedCircuitKey === JSON.stringify(draft);
    const keptEdits = prepared && s.preparedWireEdits?.length ? s.preparedWireEdits : null;
    delete s.preparedWireEdits;
    s.plan = prepared ? s.preparedCircuitPlan : generateGeneralPlan(draft, (s.plan?.revision || 0) + 1, draft === s.approvedCircuit ? s.layoutPositions || {} : {});
    Object.assign(s, {preparedCircuitPlan: null, preparedCircuitKey: null, layoutPositions: planPlacements(s.plan), approvedCircuit: structuredClone(draft), intent: s.plan.intent,
      pendingCircuit: null, pendingIntent: null, proposal: null, choices: [], intentUploaded: false, connectionChanged: false, reviewingApproved: false, reviewEditing: false});
    delete s.detailRequest;
    // The circuit on the board is the one already built (only the behaviour
    // changed): the part boxes on the photo, the assembly's progress and the
    // diagnosis results stay (restamped for the new plan).
    const same = sameBuild(old, s.plan);
    if (same) {
      if (s.review) s.review.planId = s.plan.id;
      s.assembly = keepAssembly(oldAssembly, s.plan);
      const record = s.assembly?.deviceTest;
      if (record) s.assembly.deviceTest = record.planId === old.id && record.revision === old.revision ? {...record, planId: s.plan.id, revision: s.plan.revision} : undefined;
      s.layoutConfirmedPlanId = s.layoutConfirmedPlanId === old.id ? s.plan.id : null;
      // The boxes belong to the photo: a live view goes back to it before the camera is put away.
      if (app.camera?.live?.() && app.camera.snapshot()) app.camera.cancelLive?.();
    } else {
      const carried = carryDiagnosis(old, oldAssembly?.deviceTest, s.plan);
      Object.assign(s, {review: null, regions: {}, assemblyStarted: false, layoutConfirmedPlanId: null, wireEdits: keptEdits, assembly: null});
      // Unchanged devices keep their 정상; only new or changed parts are diagnosed.
      if (carried) s.carriedDiagnosis = carried; else delete s.carriedDiagnosis;
    }
    app.parts.register(s.plan, same ? null : {});
    s.layoutRevisionActive = false;
    s.layoutSelections = [];
    ctx.layoutEdit = null;
    ctx.layoutFeedback = '';
    s.dragHint = true;
    ctx.nav.toDesign();
    app.chat.say('assistant', '회로도를 생성했습니다.');
  }

  // ---- Pins found by the diagnosis ----

  // A device answered on another Arduino pin than the drawing's. The circuit
  // takes that pin (a swap when it was another device's), the code's pin
  // follows, and the assembly is left as built. false when the pin cannot do
  // the device's job (the diagnosis then tells to move the wire).
  function matchPinsToBoard({id, expected, found}) {
    const s = ctx.state();
    if (!s?.plan || !s.approvedCircuit) return false;
    let changed;
    try { changed = matchBoardPin(s.approvedCircuit, s.plan, 'UNO:' + expected, 'UNO:' + found); } catch { return false; }
    ctx.assembly.stopTest();
    const reply = app.chat.beginReply();
    reply.update('회로도와 코드를 지금 꽂힌 위치에 맞게 수정하고 있습니다.');
    const working = [...document.querySelectorAll('#chat-history .chat-message.cp2-streaming')].at(-1);
    working?.classList.add('cp22-working');
    setTimeout(() => {
      if (ctx.state() !== s) { reply.remove(); return; }
      const old = s.plan, kept = assemblyCurrent(s) ? s.assembly : null, record = kept?.deviceTest;
      s.approvedCircuit = changed.draft;
      s.draft = structuredClone(changed.draft);
      s.plan = changed.plan;
      s.layoutPositions = planPlacements(s.plan);
      if (kept) {
        s.assembly = keepAssembly(kept, s.plan);
        // Results stay with the new plan, the moved devices' too (a pin change is not diagnosed again).
        if (record?.planId === old.id && record.revision === old.revision) s.assembly.deviceTest = {planId: s.plan.id, revision: s.plan.revision, results: {...record.results}};
      }
      // Built as it is: what was marked built and photographed is this plan now.
      if (s.builtPlan) s.builtPlan = builtMarks(s.plan);
      if (s.shotPlan) s.shotPlan = reviewSignature(s.plan);
      if (s.runCode) {
        const code = patchCodePins(s.runCode.code, changed.moves);
        if (code) s.runCode = {...s.runCode, code, signature: codeSignature(s.plan), planId: s.plan.id, revision: s.plan.revision, at: Date.now()};
      }
      app.parts.register(s.plan, null);
      const c = s.plan.components.find(x => x.id === id), name = c ? displayName(c) : id;
      working?.classList.remove('cp22-working');
      const button = TEST_LABELS[ctx.assembly.testMode?.()] || TEST_LABELS.run;
      reply.finish(`${josa(name, ['이', '가'])} ${found}에 연결되어 있습니다. 실제 연결에 맞게 회로도와 코드를 수정했습니다.\n${josa(button, ['을', '를'])} 눌러 남은 부품을 이어서 진단해 주세요.`);
      ctx.save();
      ctx.render();
    }, 900);
    return true;
  }

  // Where to move the wires to match the drawing; the diagnosis goes on.
  // When the pin it is in is another device's, the two were swapped: both move.
  function declinePinMatch({id, expected, found}) {
    const s = ctx.state();
    if (!s?.plan) return;
    const nameOf = cid => { const c = s.plan.components.find(x => x.id === cid); return c ? displayName(c) : cid; };
    const other = s.plan.components.find(c => c.id !== id && Object.values(c.pins || {}).includes(found));
    const moves = [`${nameOf(id)} 점퍼선을 ${found}에서 ${ro(expected)}`, ...(other ? [`${nameOf(other.id)} 점퍼선을 ${expected}에서 ${ro(found)}`] : [])];
    app.chat.say('assistant', `${moves.join(', ')} 옮겨 꽂아 주세요.`);
    ctx.save();
  }

  // ---- Questions from the assembly guide and the diagnosis ----

  // A suggested question is sent at once with its step; 직접 질문 ties the
  // step to the next chat message (the panel over the input names it).
  function askAboutStep({question, stage}) {
    const projectId = ctx.projectId();
    if (!projectId) return;
    app.emit('chat-open');
    if (question) {
      if (ctx.busy || ctx.chatController) { app.toast('진행 중인 작업이 끝나면 요청해 주세요.'); return; }
      void askStep(question, stage);
      return;
    }
    ctx.chatStep = {projectId, stage};
    ctx.render();
    const input = ctx.$('chat-input');
    if (input) {
      input.focus();
      const range = document.createRange();
      range.selectNodeContents(input);
      range.collapse(false);
      getSelection().removeAllRanges();
      getSelection().addRange(range);
    }
  }

  async function askStep(text, stage) {
    ctx.chatStep = null;
    app.chat.say('user', text);
    const s = ctx.state();
    const parts = (s?.plan?.components || []).map(c => c.name + (c.value ? ' ' + c.value + 'Ω' : ''));
    await answer(() => stepPrompt({stage, parts, history: recent(-8, -1, 1500), text}));
  }

  // A failed upload the AI can look into: the user's bubble is the panel's
  // note, and the AI explains arduino-cli's text.
  async function askUploadFailure({note, log: raw, board, port}) {
    if (!ctx.projectId()) return;
    app.emit('chat-open');
    app.chat.say('user', note);
    await answer(() => uploadFailurePrompt({board, port, raw}));
  }

  return {chat, prepareCircuitDetails, recoverSavedLayout, changeBreadboard, approveGeneral, matchPinsToBoard, declinePinMatch,
    askAboutStep, askUploadFailure, stampShot, stampBuilt};
}
