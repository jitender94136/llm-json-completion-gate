
'use strict';
const configs={
 openai:{field:'choices[i].finish_reason',label:'OpenAI Chat Completions',reasons:{stop:'stop',length:'limit',content_filter:'blocked',tool_calls:'workflow',function_call:'workflow'}},
 claude:{field:'stop_reason',label:'Claude Messages',reasons:{end_turn:'stop',max_tokens:'limit',model_context_window_exceeded:'limit',stop_sequence:'custom',tool_use:'workflow',pause_turn:'workflow',refusal:'blocked',schema_enforcement_failed:'failed'}},
 gemini:{field:'candidates[i].finishReason',label:'Gemini generateContent',reasons:{STOP:'stop',MAX_TOKENS:'limit',CONTINUATION:'workflow',SAFETY:'blocked',RECITATION:'blocked',BLOCKLIST:'blocked',PROHIBITED_CONTENT:'blocked',SPII:'blocked',MALFORMED_FUNCTION_CALL:'failed',UNEXPECTED_TOOL_CALL:'workflow',TOO_MANY_TOOL_CALLS:'workflow',MISSING_THOUGHT_SIGNATURE:'failed',MALFORMED_RESPONSE:'failed',OTHER:'unknown',FINISH_REASON_UNSPECIFIED:'unknown'}}
};
const owns=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
function diagnose(payload,provider,reason,confirmed){
 const cfg=owns(configs,provider)?configs[provider]:null;
 const known=cfg&&owns(cfg.reasons,reason);
 const group=known?cfg.reasons[reason]:'unknown';
 const metadata=known?cfg.field+' = '+reason:'Missing or unsupported reason';
 let syntax='valid';
 if(typeof payload!=='string'||payload.length>1000000)syntax='not_checked';
 else if(!payload.replace(/[ \t\r\n]/g,''))syntax='empty';
 else {try{JSON.parse(payload)}catch{syntax='invalid'}}
 const advice={
  limit:'Hold the response. Inspect the output/context budget and original request; retry or resume only as supported by the provider, with bounded cost. Check expected data again.',
  blocked:'Hold the response. Inspect documented provider refusal or filtering metadata; do not treat suppressed output as a successful JSON result.',
  workflow:'Hold the response. An additional workflow step or continuation may be needed; inspect the original provider response before deciding.',
  custom:'Hold the response. A configured stop sequence can end generation early; verify the full expected content.',
  failed:'Hold the response. Inspect the original provider error and request configuration.',
  unknown:'Retrieve the final stop metadata for this exact candidate. Syntax alone cannot show why generation stopped.',
  stop:'Check the schema, expected fields and counts, and any other acceptance criteria. A reported stop may include a configured stop sequence.'
 };
 let code,tone;
 if(group==='limit'){code='LIMIT_REPORTED';tone='bad'}
 else if(group==='blocked'){code='BLOCKED_REPORTED';tone='bad'}
 else if(group==='workflow'){code='WORKFLOW_NOT_VERIFIED';tone='warn'}
 else if(group==='failed'){code='PROVIDER_FAILURE_REPORTED';tone='bad'}
 else if(syntax==='not_checked'){code='INPUT_NOT_CHECKED';tone='warn'}
 else if(syntax!=='valid'){code='JSON_NOT_VALID';tone='bad'}
 else if(group==='custom'){code='CUSTOM_STOP_REVIEW';tone='warn'}
 else if(group==='unknown'){code='COMPLETION_UNKNOWN';tone='warn'}
 else if(confirmed!==true){code='FINAL_CANDIDATE_UNCONFIRMED';tone='warn'}
 else {code='VALID_JSON_STOP_REPORTED';tone='ok'}
 const titles={LIMIT_REPORTED:'Do not accept: output/context limit reported',BLOCKED_REPORTED:'Do not accept: provider blocking reported',WORKFLOW_NOT_VERIFIED:'Hold: workflow or continuation not verified',PROVIDER_FAILURE_REPORTED:'Do not accept: provider failure reported',INPUT_NOT_CHECKED:'Hold: input not checked',JSON_NOT_VALID:'Do not accept: JSON is empty or invalid',CUSTOM_STOP_REVIEW:'Hold: custom stop sequence reported',COMPLETION_UNKNOWN:'Hold: completion unknown',FINAL_CANDIDATE_UNCONFIRMED:'Hold: final candidate not confirmed',VALID_JSON_STOP_REPORTED:'Valid JSON; stop reported'};
 let next=advice[group];
 if(syntax!=='valid'&&group!=='limit'&&group!=='blocked'&&group!=='workflow'&&group!=='failed')next='Obtain the exact output and resolve the syntax issue first. '+next;
 if(code==='FINAL_CANDIDATE_UNCONFIRMED')next='Confirm the final candidate and check separate refusal, tool-call and continuation indicators. '+next;
 return {code,title:titles[code],tone,syntax,metadata,next,provider:cfg?cfg.label:'Unsupported provider',confirmed:confirmed===true};
}

module.exports={diagnose};
