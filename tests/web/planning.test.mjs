import test from 'node:test';
import assert from 'node:assert/strict';
import {emptyProjectState,projectState,acceptDraft,canReviewProposal,draftValidationFeedback} from '../../public/js/domain/planning.mjs';
const complete={supported:true,readyForApproval:true,circuitKind:'button-rgb-cycle',title:'버튼 색상 전환',questions:[],components:['RGB LED','버튼','저항 3개'],intent:{trigger:'press-cycle',sequence:['blue','red'],initial:'off',brightness:100},hardware:{board:'uno-r3',footprint:'dip-rgb-tact-5x7.25',polarity:'cathode',pinOrder:['R','COM','G','B'],resistance:470}};
test('internal layout failures do not become unresolved user requirements',()=>{
 assert.equal(draftValidationFeedback({draftError:'경로 실패',draftFailureCode:'LAYOUT_SEARCH_EXHAUSTED'}),'');
 assert.equal(draftValidationFeedback({draftError:'작업자 실패',draftFailureCode:'LAYOUT_WORKER_FAILED'}),'');
 assert.equal(draftValidationFeedback({draftError:'점퍼 삽입 공간이 부족합니다: B1:A1'}),'');
 assert.equal(draftValidationFeedback({draftError:'LED 채널마다 저항이 필요합니다',draftFailureCode:'DRAFT_INVALID'}),'LED 채널마다 저항이 필요합니다');
});
test('unanswered choices keep a partial draft without attempting a layout or publishing approval',()=>{
 const s=emptyProjectState(),circuit={title:'미완성',parts:[]};
 acceptDraft(s,{circuit,readyForApproval:true,choices:[{question:'보드는?',options:[]}]},'요청');
 assert.equal(s.circuitDraft,circuit);assert.equal(s.draftError,null);assert.equal(s.pendingCircuit,null);assert.equal(canReviewProposal(s),false);
});
test('a new project has no intent, parts, board or guide',()=>{
  const s=projectState({});assert.equal(s.intent,null);assert.equal(s.plan,null);assert.deepEqual(s.hardwareDraft,{});assert.equal(canReviewProposal(s),false);
  const a=projectState({}),b=projectState({});a.hardwareDraft.board='uno-r3';assert.deepEqual(b.hardwareDraft,{});
});
test('old defaults are removed while approved projects are preserved',()=>{
  const legacy={cp2:{version:1,intent:complete.intent,hardwareDraft:complete.hardware,plan:null}};
  assert.equal(projectState(legacy).intent,null);assert.deepEqual(legacy.cp2.hardwareDraft,{});
  const approved={cp2:{version:1,intent:complete.intent,plan:{id:'approved'},hardwareDraft:complete.hardware}};
  assert.equal(projectState(approved).plan.id,'approved');assert.deepEqual(approved.cp2.intent,complete.intent);
});

test('a new project starts the circuit conversation',async()=>{
  const {initializeProject,projectMode,chatOnlyProject}=await import('../../public/js/domain/planning.mjs');
  assert.throws(()=>initializeProject({},null));assert.throws(()=>initializeProject({},'existing'));
  const fresh=initializeProject({},'new');assert.equal(projectMode(fresh),'new');assert.equal(chatOnlyProject(fresh),true);assert.equal(fresh.cp2.plan,null);
  const restored=JSON.parse(JSON.stringify(fresh));assert.equal(chatOnlyProject(restored),true);
  restored.cp2.plan={id:'approved'};assert.equal(chatOnlyProject(restored),true);
  restored.cp2.assemblyStarted=true;assert.equal(chatOnlyProject(restored),false);
});

test('cancelling choices persists across restore but does not resolve unanswered requirements',async()=>{
  const {choicesOpen}=await import('../../public/js/domain/choices.mjs');
  const project={cp2:emptyProjectState()};acceptDraft(project.cp2,{choices:[{question:'보드는?',options:[{id:'r3',label:'Uno R3'}]}],questions:['보드는?'],readyForApproval:false},'회로');
  assert.equal(choicesOpen(project.cp2),true);project.cp2.choicesDismissed=true;
  const restored=projectState(JSON.parse(JSON.stringify(project)));assert.equal(choicesOpen(restored),false);assert.equal(restored.choices.length,1);assert.equal(canReviewProposal(restored),false);
  // A next question without options is asked in the chat, not as a card, and still blocks approval.
  acceptDraft(restored,{choices:[{question:'다음 질문',options:[]}],questions:['다음 질문']},'다시');assert.equal(choicesOpen(restored),false);assert.deepEqual(restored.proposal.questions,['다음 질문']);assert.equal(canReviewProposal(restored),false);
});
test('retired revision flags are removed without changing saved circuits or pending work',()=>{
 const plan={id:'approved-plan'},approved={title:'기존 회로'},pending={title:'수정 중인 회로'};
 const project={cp2:{...emptyProjectState(),plan,approvedCircuit:approved,pendingCircuit:pending,editingConfiguration:true,revisionConversation:true,intentUploaded:true}};
 const before=structuredClone(project.cp2);delete before.editingConfiguration;delete before.revisionConversation;
 assert.deepEqual(projectState(project),before);
 assert.equal(project.cp2.plan,plan);assert.equal(project.cp2.approvedCircuit,approved);assert.equal(project.cp2.pendingCircuit,pending);
 assert.deepEqual(projectState(project),before);
});
