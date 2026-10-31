(globalThis.TURBOPACK||(globalThis.TURBOPACK=[])).push(["object"==typeof document?document.currentScript:void 0,52683,e=>{
"use strict";
var t=e.i(47167),s=e.i(43476),n=e.i(71645);
let i={
claude:"Claude",openai:"OpenAI",gemini:"Gemini",glm:"GLM",grok:"Grok",deepseek:"DeepSeek",qwen:"Qwen",kimi:"Kimi",mistral:"Mistral",cursor:"Cursor",copilot:"Copilot",windsurf:"Windsurf",aider:"Aider",generic:"Agent"}
,a={
claude:"/ai-logos/claude.png",openai:"/ai-logos/openai.png",gemini:"/ai-logos/gemini.png",glm:"/ai-logos/glm.png",grok:"/ai-logos/grok.png",deepseek:"/ai-logos/deepseek.png",qwen:"/ai-logos/qwen.png",kimi:"/ai-logos/kimi.png",mistral:"/ai-logos/mistral.png",cursor:"/ai-logos/cursor.png",copilot:"/ai-logos/copilot.png",windsurf:"/ai-logos/windsurf.png",aider:"/ai-logos/aider.png"}
;
function r({
className:e}
){
return(0,s.jsxs)("svg",{
viewBox:"0 0 44 44",fill:"none",className:e,"aria-hidden":"true",children:[(0,s.jsx)("circle",{
cx:"22",cy:"22",r:"18.5",stroke:"#b3403a",strokeWidth:"2.6"}
),(0,s.jsx)("path",{
d:"M15.6 15.6 L28.4 28.4 M28.4 15.6 L15.6 28.4",stroke:"#b3403a",strokeWidth:"3.1",strokeLinecap:"round"}
)]}
)}
function o({
className:e}
){
return(0,s.jsxs)("svg",{
viewBox:"0 0 30 30",className:e,"aria-hidden":"true",children:[(0,s.jsx)("rect",{
x:"1",y:"1",width:"28",height:"28",rx:"7",fill:"#161616"}
),(0,s.jsx)("path",{
d:"M9.2 15.3 L15 9.5 L20.8 15.3",stroke:"#f5f4ef",strokeWidth:"2.4",strokeLinecap:"round",strokeLinejoin:"round",fill:"none"}
),(0,s.jsx)("path",{
d:"M9.2 20.7 L15 14.9 L20.8 20.7",stroke:"#f5f4ef",strokeWidth:"2.4",strokeLinecap:"round",strokeLinejoin:"round",fill:"none",opacity:"0.45"}
)]}
)}
function l({
label:e,className:t}
){
return(0,s.jsx)("span",{
className:`grid place-items-center rounded-[7px] bg-ink text-[0.62em] font-bold text-surface ${
t??""}
`,children:e.slice(0,1).toUpperCase()}
)}
function c({
ai:e,className:t}
){
let[r,c]=(0,n.useState)(!1),d=e&&e in i?e:"generic",p=a[d];
return p&&!r?(0,s.jsx)("img",{
src:p,alt:"",className:t,onError:()=>c(!0),style:{
objectFit:"contain"}
}
):"generic"===d?(0,s.jsx)(o,{
className:t}
):(0,s.jsx)(l,{
label:i[d],className:t}
)}
function d(e){
return e.gameName??e.publicName??e.placeName}
function p({
placeId:e,universeId:t,name:i,t:a}
){
let[r,o]=(0,n.useState)(!1);
if(!r&&e&&a){
let n=t&&t>0?`&universeId=${
t}
`:"";
return(0,s.jsx)("img",{
src:`/api/assets/gamecover?t=${
encodeURIComponent(a)}
&placeId=${
e}
${
n}
`,alt:"",width:88,height:88,onError:()=>o(!0),className:"size-[88px] shrink-0 rounded-[10px] border border-line object-cover"}
)}
return(0,s.jsx)("div",{
className:"grid size-[88px] shrink-0 place-items-center rounded-[10px] border border-line bg-surface-2 text-[26px] font-semibold text-faint",children:i.slice(0,1).toUpperCase()}
)}
function x({
player:e,t}
){
let[i,a]=(0,n.useState)(!1);
return!i&&e&&t?(0,s.jsx)("img",{
src:`/api/assets/avatar?t=${
encodeURIComponent(t)}
&user=${
encodeURIComponent(e)}
`,alt:"",width:44,height:44,onError:()=>a(!0),className:"size-11 shrink-0 rounded-full border border-line object-cover"}
):(0,s.jsx)("div",{
className:"grid size-11 shrink-0 place-items-center rounded-full border border-line bg-surface-2 text-[15px] font-semibold text-faint",children:e.slice(0,1).toUpperCase()}
)}
function u({
s:e,t}
){
let n=function(e){
let t=e.lastState??{
}
,s=[],n=Number(t.players);
Number.isFinite(n)&&s.push(`${
n}
 players`);
let i=Number(t.health);
Number.isFinite(i)&&s.push(`${
Math.round(i)}
 hp`);
let a=t.position;
if("string"==typeof a&&a.length>0){
let e=a.split(",").map(e=>Number(e.trim())).filter(e=>Number.isFinite(e));
e.length>=3&&s.push(`${
e.map(e=>Math.round(10*e)/10).join(", ")}
`)}
let r=t.team;
"string"==typeof r&&"none"!==r&&r.length>0&&s.push(r);
let o=Math.max(0,Math.round((Date.now()-e.startedAt)/1e3));
return e.startedAt>0&&s.push(`${
Math.floor(o/60)}
m ${
o%60}
s`),s}
(e);
return(0,s.jsxs)("div",{
className:"flex items-center gap-3.5 rounded-[10px] border border-line bg-surface-2 px-3.5 py-3",children:[(0,s.jsx)(p,{
placeId:e.placeId,universeId:e.universeId,name:d(e),t:t}
),(0,s.jsx)(x,{
player:e.player,t:t}
),(0,s.jsxs)("div",{
className:"min-w-0 flex-1",children:[(0,s.jsxs)("div",{
className:"flex items-baseline gap-2",children:[(0,s.jsx)("span",{
className:"truncate text-[14px] font-medium text-ink",children:e.player}
),(0,s.jsx)("span",{
className:`ml-auto shrink-0 text-[12.5px] font-medium tabular-nums ${
e.online?"text-green":"text-muted"}
`,children:e.online?`Live ${
e.ageSec}
s`:`Stale ${
e.ageSec}
s`}
)]}
),(0,s.jsxs)("div",{
className:"mt-0.5 truncate text-[13px] text-ink-soft",title:d(e)!==e.placeName?e.placeName:void 0,children:[d(e),e.placeId>0?` (${
e.placeId}
)`:""," / ",e.executor]}
),(0,s.jsx)("div",{
className:"mt-1 truncate text-[12.5px] tabular-nums text-muted",children:n.join("  /  ")}
)]}
)]}
)}
function m({
lines:e}
){
let t=(0,n.useRef)(null),i=(0,n.useRef)(!0);
return(0,n.useEffect)(()=>{
let e=t.current;
e&&i.current&&(e.scrollTop=e.scrollHeight)}
,[e]),(0,s.jsx)("div",{
ref:t,onScroll:()=>{
let e=t.current;
e&&(i.current=e.scrollHeight-e.scrollTop-e.clientHeight<24)}
,className:"line-window h-[92px] overflow-y-auto rounded-[10px] border border-line bg-surface-2 px-3.5 py-1.5",children:0===e.length?(0,s.jsx)("p",{
className:"px-1 py-6 text-center text-[13.5px] text-ink-soft",children:"Waiting for the agent to act - every tool call shows up here live."}
):e.map(e=>{
let t="ok"===e.status?"text-green":"error"===e.status?"text-red":"text-muted",n="running"===e.status?"Running":"ok"===e.status?"ok":e.status;
return(0,s.jsxs)("div",{
className:"flex items-baseline gap-2.5 px-1 py-[3px]",children:[(0,s.jsx)("span",{
className:"shrink-0 text-[12px] tabular-nums text-faint",children:new Date(e.t).toLocaleTimeString([],{
hour12:!1}
)}
),(0,s.jsx)("span",{
className:`shrink-0 text-[13px] font-medium ${
"connect"===e.kind?"text-ink":"text-ink-soft"}
`,children:e.label}
),(0,s.jsx)("span",{
className:`shrink-0 text-[12.5px] font-medium ${
t}
`,children:n}
),"number"==typeof e.ms?(0,s.jsxs)("span",{
className:"shrink-0 text-[12px] tabular-nums text-faint",children:[Math.round(e.ms),"ms"]}
):null,(0,s.jsx)("span",{
className:"ml-auto truncate font-mono text-[12px] text-muted",children:e.detail?function(e,t=200){
let s;
try{
s="string"==typeof e?e:JSON.stringify(e)}
catch{
s=String(e)}
return void 0===s&&(s="null"),(s=s.replace(/\s+/g," ").trim()).length>t?s.slice(0,t)+" ...":s}
(e.detail,120):""}
)]}
,e.id)}
)}
)}
function h(){
let[e,i]=(0,n.useState)(null),[a,l]=(0,n.useState)(null),[d,p]=(0,n.useState)(!1),[x,h]=(0,n.useState)(!0),[f,g]=(0,n.useState)(!1),[b,j]=(0,n.useState)(!1),k=(0,n.useRef)(!1);
(0,n.useEffect)(()=>{
queueMicrotask(()=>{
let e=localStorage.getItem("uplink_visitor_token");
if(!e){
let t="object"==typeof crypto&&"function"==typeof crypto.randomUUID?crypto.randomUUID():`${
Math.random().toString(36).slice(2)}
${
Date.now().toString(36)}
`;
e=`v-${
t}
`,localStorage.setItem("uplink_visitor_token",e)}
let t=localStorage.getItem("uplink_token");
t||(t=e,localStorage.setItem("uplink_token",t)),i(t)}
)}
,[]);
let y=(0,n.useCallback)(async()=>{
if(e)try{
let t=await fetch(`/api/admin/state?t=${
encodeURIComponent(e)}
`,{
cache:"no-store"}
);
if(!t.ok)return void p(!1);
let s=await t.json();
l(s),p(!0),(s.sessions?.length??0)>0&&!k.current&&(k.current=!0,h(!1))}
catch{
p(!1)}
}
,[e]);
(0,n.useEffect)(()=>{
if(!e)return;
let t=()=>void y();
queueMicrotask(t);
let s=setInterval(t,1200);
return()=>clearInterval(s)}
,[y,e]);
let[N,v]=(0,n.useState)("");
(0,n.useEffect)(()=>{
queueMicrotask(()=>v(window.location.origin))}
,[]);
let w=(0,n.useMemo)(()=>(t.default.env.NEXT_PUBLIC_UPLINK_BRIDGE_URL||t.default.env.NEXT_PUBLIC_VERCEL_URL||N||"https://t1jnh88qpc81-d.space-z.ai").replace(/\/+$/,""),[N]),$=e?`getgenv().GameLinkBase = "${
w}
"
getgenv().GameLinkToken = "${
e}
"
loadstring(game:HttpGet("https://raw.githubusercontent.com/Toluwerr/Scripts-/main/GameLink.lua"))()`:"",S=e?`Connect to my Uplink bridge - it links my Roblox game client (executor daemon) to the web so you can inspect and drive my live session.
1. Connect first - the server detects which AI you are from your User-Agent, no naming needed. Optionally report your model. This flips my dashboard to Connected and I see what you do live:
   curl -s -X POST "${
w}
/api/agent/connect?t=${
e}
" -H "content-type: application/json" -d '{
"model":"your model id, optional"}
'
2. Fetch the brief - it describes everything (auth, endpoints, all 28 tools, my live session state):
   ${
w}
/api/link/brief?t=${
e}

3. Auth: pass the token as ?t=${
e}
 (or x-link-token header) on every request.
4. Check my sessions:  curl -s "${
w}
/api/admin/state?t=${
e}
"
5. Run a tool (blocks up to 25s for my game client to answer):
   curl -s -X POST "${
w}
/api/admin/tools?t=${
e}
" -H "content-type: application/json" -d '{
"name":"get-players"}
'
This token is scoped to my sessions only - you cannot see or touch anyone else's.
Start now: connect, fetch the brief, list my sessions and tell me what you see.`:"",C=async(e,t)=>{
try{
await navigator.clipboard.writeText(e),t(!0),window.setTimeout(()=>t(!1),1500)}
catch{
t(!1)}
}
,I=(0,n.useMemo)(()=>[...a?.sessions??[]].sort((e,t)=>e.mine===t.mine?(t.lastSeen??0)-(e.lastSeen??0):e.mine?-1:1),[a]),L=I.find(e=>e.online)??I[0],U=a?d?L?L.online?`Live ${
L.ageSec}
s`:`Stale ${
L.ageSec}
s`:"No session":"Offline":"Syncing",M=a?d?L?.online?"text-green":"text-muted":"text-red":"text-faint",R=a?.agent??{
connected:!1,ai:null,label:null,model:null,sinceSec:0}
,T=[...a?.activity??[]],_=a?.cmds?.length??0,q=a?.events?.length??0,A=[`${
I.length}
 ${
1===I.length?"session":"sessions"}
`,"28 tools",`${
_}
 ${
1===_?"command":"commands"}
`,`${
q}
 ${
1===q?"event":"events"}
`];
return(0,s.jsx)("div",{
className:"flex min-h-screen justify-center px-5 py-9 sm:py-12",children:(0,s.jsxs)("main",{
className:"flex w-full max-w-[840px] flex-col rounded-[12px] border-[1.5px] border-line-strong bg-surface shadow-card",children:[(0,s.jsxs)("header",{
className:"flex items-center justify-between gap-4 border-b border-line-soft px-6 py-4",children:[(0,s.jsxs)("span",{
className:"flex items-center gap-2.5",children:[(0,s.jsx)(o,{
className:"size-[20px]"}
),(0,s.jsx)("span",{
className:"text-[15px] font-semibold tracking-[-0.01em]",children:"Uplink"}
),(0,s.jsx)("span",{
className:"hidden text-[12.5px] text-muted sm:inline",children:"live Roblox executor bridge"}
)]}
),(0,s.jsxs)("div",{
className:"flex items-center gap-4",children:["number"==typeof a?.queued&&a.queued>0?(0,s.jsxs)("span",{
className:"hidden text-[12.5px] tabular-nums text-faint sm:inline",children:[a.queued," queued"]}
):null,(0,s.jsx)("span",{
className:`text-[12.5px] font-medium tabular-nums ${
M}
`,children:U}
),(0,s.jsx)("button",{
type:"button",onClick:()=>h(e=>!e),className:"rounded-[10px] border border-line px-3 py-1.5 text-[12.5px] font-medium text-ink-soft transition-colors hover:bg-surface-2 hover:text-ink active:translate-y-[0.5px]",children:"Connect"}
)]}
)]}
),x?(0,s.jsxs)("section",{
className:"border-b border-line-soft px-6 py-5",children:[(0,s.jsxs)("div",{
className:"flex items-center justify-between gap-3",children:[(0,s.jsx)("span",{
className:"text-[13px] text-ink-soft",children:"Run this in your executor"}
),(0,s.jsxs)("div",{
className:"flex items-center gap-2",children:[(0,s.jsx)("button",{
type:"button",onClick:()=>void C($,g),className:"rounded-[10px] border border-line px-3 py-1.5 text-[12.5px] font-medium text-ink-soft transition-colors hover:bg-surface-2 hover:text-ink active:translate-y-[0.5px]",children:f?"Copied":"Copy"}
),(0,s.jsx)("button",{
type:"button",onClick:()=>h(!1),className:"rounded-[10px] border border-line px-3 py-1.5 text-[12.5px] font-medium text-ink-soft transition-colors hover:bg-surface-2 hover:text-ink active:translate-y-[0.5px]",children:"Hide"}
)]}
)]}
),(0,s.jsx)("pre",{
className:"mt-3 overflow-x-auto rounded-[10px] border border-line bg-surface-2 px-4 py-3.5 font-mono text-[12.5px] leading-[1.7] text-ink",children:$}
),(0,s.jsx)("p",{
className:"mt-2.5 text-[12.5px] text-faint",children:"Your session is private - only this browser and the snippet above can see it."}
)]}
):null,(0,s.jsxs)("section",{
className:"border-b border-line-soft",children:[(0,s.jsxs)("div",{
className:"flex items-baseline gap-2 px-6 pb-1 pt-4",children:[(0,s.jsx)("span",{
className:"text-[11px] font-semibold uppercase tracking-[0.09em] text-muted",children:"Sessions"}
),(0,s.jsx)("span",{
className:"text-[11px] tabular-nums text-faint",children:I.length}
)]}
),(0,s.jsx)("div",{
className:"flex flex-col gap-2 px-4 pb-4 pt-2 sm:px-5",children:0===I.length?(0,s.jsx)("p",{
className:"py-8 text-center text-[14.5px] text-ink-soft",children:"No session yet - run the snippet above."}
):I.map(t=>(0,s.jsx)(u,{
s:t,t:e??""}
,t.sid))}
)]}
),(0,s.jsxs)("section",{
className:"border-b border-line-soft",children:[(0,s.jsxs)("div",{
className:"flex items-baseline gap-2 px-6 pb-1 pt-4",children:[(0,s.jsx)("span",{
className:"text-[11px] font-semibold uppercase tracking-[0.09em] text-muted",children:"Agent"}
),(0,s.jsx)("span",{
className:`ml-auto text-[12.5px] font-medium ${
R.connected?"text-green":"text-muted"}
`,children:R.connected?`Connected${
R.sinceSec?` ${
R.sinceSec}
s`:""}
`:"Not connected"}
)]}
),(0,s.jsx)("div",{
className:"px-4 pb-4 pt-2 sm:px-5",children:R.connected?(0,s.jsxs)("div",{
className:"flex items-start gap-4 rounded-[10px] border border-line bg-surface-2 p-3.5",children:[(0,s.jsxs)("div",{
className:"flex w-[132px] shrink-0 flex-col items-start gap-1.5",children:[(0,s.jsx)(c,{
ai:R.ai,className:"size-[26px]"}
),(0,s.jsx)("span",{
className:"text-[13.5px] font-semibold leading-tight text-ink",children:R.label??"Agent"}
),R.model?(0,s.jsx)("span",{
className:"w-full truncate font-mono text-[11.5px] text-muted",children:R.model}
):null,(0,s.jsx)("span",{
className:"text-[11.5px] tabular-nums text-faint",children:"detected automatically"}
)]}
),(0,s.jsx)("div",{
className:"min-w-0 flex-1",children:(0,s.jsx)(m,{
lines:T}
)}
)]}
):(0,s.jsxs)("div",{
className:"flex h-[148px] flex-col items-center justify-center gap-3 rounded-[10px] border border-line bg-surface-2",children:[(0,s.jsx)(r,{
className:"size-[46px]"}
),(0,s.jsx)("span",{
className:"text-[14.5px] font-medium text-ink-soft",children:"No agent connected"}
)]}
)}
)]}
),(0,s.jsxs)("section",{
className:"border-b border-line-soft px-6 py-5",children:[(0,s.jsx)("div",{
className:"flex items-baseline gap-2",children:(0,s.jsx)("span",{
className:"text-[11px] font-semibold uppercase tracking-[0.09em] text-muted",children:"Handoff"}
)}
),(0,s.jsx)("p",{
className:"mt-2 text-[13px] text-ink-soft",children:"Starting a new chat? This is the handoff - paste it so a fresh agent can connect to your sessions. It connects first, then works."}
),(0,s.jsx)("pre",{
className:"mt-3 max-h-[280px] overflow-x-auto overflow-y-auto whitespace-pre rounded-[10px] border border-line bg-surface-2 px-4 py-3.5 font-mono text-[12px] leading-[1.7] text-ink",children:S}
),(0,s.jsxs)("div",{
className:"mt-2.5 flex items-center justify-between gap-3",children:[(0,s.jsx)("span",{
className:"text-[12.5px] text-faint",children:"It embeds your private token - only your sessions are reachable through it."}
),(0,s.jsx)("button",{
type:"button",onClick:()=>void C(S,j),className:"shrink-0 rounded-[10px] border border-line px-3 py-1.5 text-[12.5px] font-medium text-ink-soft transition-colors hover:bg-surface-2 hover:text-ink active:translate-y-[0.5px]",children:b?"Copied":"Copy handoff"}
)]}
)]}
),(0,s.jsxs)("footer",{
className:"mt-auto flex items-center justify-between gap-3 border-t border-line-soft px-6 py-3.5",children:[(0,s.jsx)("span",{
className:"text-[12.5px] tabular-nums text-faint",children:A.join(" / ")}
),(0,s.jsx)("span",{
className:"shrink-0 text-[12.5px] text-faint",children:"1s poll / agent activity"}
)]}
)]}
)}
)}
e.s(["default",()=>h],52683)}
]);
