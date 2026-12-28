const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const KEY = "orbit_workspace_v02";
const defaultData = {agents:[],tasks:[],projects:[],automations:[],schedules:[],plugins:[],files:[],messages:[],chats:[]};
let data = load();
let taskFilter = "all";
let simpleMode = "";
let attachedChatFiles = [];
let authenticated = false;
let workspaceSaveTimer;
let workspaceSyncInProgress = false;
let workspaceSyncPending = false;
let chatRequestInProgress = false;
let modelAgreementInProgress = false;
let modelAgreementAccepted = false;
function load(){try{return {...defaultData,...JSON.parse(localStorage.getItem(KEY)||"{}")}}catch{return structuredClone(defaultData)}}
function save(){saveActiveChat();localStorage.setItem(KEY,JSON.stringify(data));renderAll();if(authenticated){clearTimeout(workspaceSaveTimer);workspaceSaveTimer=setTimeout(syncWorkspace,500)}}
function esc(s=""){return String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}
function toast(msg){const t=$("#toast");t.textContent=msg;t.classList.add("show");setTimeout(()=>t.classList.remove("show"),2400)}
function id(){return Math.random().toString(36).slice(2,9)}
function formatAttachmentSize(bytes){if(bytes<1024)return `${bytes} B`;if(bytes<1024*1024)return `${(bytes/1024).toFixed(1)} KB`;if(bytes<1024*1024*1024)return `${(bytes/(1024*1024)).toFixed(1)} MB`;return `${(bytes/(1024*1024*1024)).toFixed(1)} GB`}
function attachmentIcon(file){const ext=(file.name.split(".").pop()||"").toLowerCase();if(file.type.startsWith("image/")||["png","jpg","jpeg","gif","webp","svg"].includes(ext))return "▧";if(file.type==="application/pdf"||ext==="pdf")return "PDF";if(["doc","docx","odt","rtf"].includes(ext))return "DOC";if(["xls","xlsx","csv"].includes(ext))return "XLS";if(["ppt","pptx"].includes(ext))return "PPT";if(["zip","rar","7z","gz"].includes(ext))return "ZIP";if(["mp3","wav","ogg","m4a"].includes(ext))return "♪";if(["mp4","mov","webm","mkv"].includes(ext))return "▶";return "▤"}
function renderChatAttachments(){const preview=$("#chatAttachmentPreview");if(!preview)return;preview.innerHTML=attachedChatFiles.map(item=>`<div class="chat-attachment-card" title="${esc(item.file.name)}"><span class="chat-attachment-icon">${esc(attachmentIcon(item.file))}</span><span class="chat-attachment-details"><span class="chat-attachment-name">${esc(item.file.name)}</span><span class="chat-attachment-size">${formatAttachmentSize(item.file.size)}</span></span><button type="button" class="chat-attachment-remove" data-remove-chat-file="${item.id}" aria-label="Remove ${esc(item.file.name)}" title="Remove attachment">×</button></div>`).join("");$("#attachmentLabel").textContent=attachedChatFiles.length?`${attachedChatFiles.length} file(s) selected`:"Attach files";preview.classList.toggle("has-attachments",attachedChatFiles.length>0)}
function chips(str){return (str||"").split(",").map(x=>x.trim()).filter(Boolean).slice(0,8).map(x=>`<span class="chip">${esc(x)}</span>`).join("")}
function agentIcon(a){return (a.name||"A").trim().charAt(0).toUpperCase()}
function showView(name){$$(".view").forEach(v=>v.classList.toggle("active",v.id===`view-${name}`));$$(".nav-item[data-view]").forEach(b=>b.classList.toggle("active",b.dataset.view===name));$("#viewTitle").textContent=({chat:"Chat",connections:"AI connections",agents:"Agent directory",delegations:"AI-to-AI tasks",projects:"Projects",automations:"Automations",scheduled:"Scheduled tasks",files:"Files",plugins:"Plugins",settings:"Settings"})[name]||name;$("#sidebar").classList.remove("open")}
function openDialog(id){document.getElementById(id).showModal()}
function closeDialog(id){document.getElementById(id).close()}
function renderAll(){renderConnections();renderDirectory();renderTasks();renderProjects();renderAutomations();renderSchedules();renderFiles();renderPlugins();renderRail();renderSelects();$("#automationCount").textContent=data.automations.length;$("#connectionCount").textContent=data.agents.length;$("#taskCount").textContent=data.tasks.length;$("#networkStatus").textContent=data.agents.length?`${data.agents.length} agent profile${data.agents.length===1?"":"s"} · not live`:"No agents connected"}
function renderConnections(){
 const el=$("#connectionsList");
 if(!data.agents.length){el.innerHTML=`<div class="empty-state"><p class="muted">No connection profiles yet. Add the first agent you want to connect.</p></div>`;return}
 el.innerHTML=data.agents.map(a=>`<article class="agent-card"><div class="card-top"><div class="agent-avatar">${agentIcon(a)}</div><div><h3>${esc(a.name)}</h3><small>${esc(a.type||"custom")} adapter · profile saved</small></div></div><p class="card-description">${esc(a.description||"No description added.")}</p><div class="chips">${chips(a.capabilities)}</div><div class="card-description"><b>Input:</b> ${esc(a.inputs||"Not specified")}<br><b>Output:</b> ${esc(a.outputs||"Not specified")}<br><b>Limits:</b> ${esc(a.limits||"Not specified")}</div><div class="card-actions"><button class="outline-btn" data-edit-agent="${a.id}">Edit profile</button><button class="outline-btn" data-toggle-agent="${a.id}">${a.enabled?"Disable":"Enable"}</button><button class="danger-btn" data-delete-agent="${a.id}">Remove</button></div></article>`).join("");
}
function renderDirectory(){
 const q=($("#agentSearch")?.value||"").toLowerCase();
 const arr=data.agents.filter(a=>(a.name+" "+a.description+" "+a.capabilities).toLowerCase().includes(q));
 $("#directoryList").innerHTML=arr.length?arr.map(a=>`<div class="directory-item"><div class="agent-avatar">${agentIcon(a)}</div><div><h3>${esc(a.name)}</h3><p>${esc(a.description||"No description")} · Inputs: ${esc(a.inputs||"—")} · Outputs: ${esc(a.outputs||"—")}</p><div class="chips" style="margin-top:8px">${chips(a.capabilities)}</div></div><span class="pill ${a.enabled?"amber":""}">${a.enabled?"Profile enabled":"Disabled"}</span></div>`).join(""):`<p class="muted">No matching agents. Add a connection profile first.</p>`;
}
function renderSelects(){
 const opts=data.agents.map(a=>`<option value="${a.id}" ${a.enabled?"":"disabled"}>${esc(a.name)}${a.enabled?"":" (disabled)"}</option>`).join("");
 $("#chatAgentSelect").innerHTML=`<option value="">No profile selected</option>${opts}`;
 $("#taskAgent").innerHTML=`<option value="">Choose agent</option>${opts}`;
}
function renderTasks(){
 const arr=data.tasks.filter(t=>taskFilter==="all"||t.status===taskFilter);
 $("#tasksList").innerHTML=arr.length?arr.map(t=>`<article class="task-card"><div class="task-symbol">⇄</div><div class="task-content"><h3>${esc(t.title)}</h3><p>${esc(t.description)}</p><div class="task-meta"><span class="pill">${esc(data.agents.find(a=>a.id===t.agentId)?.name||"Unassigned")}</span><span class="pill">${esc(t.skills||"No capability tag")}</span><span class="pill ${t.status==="completed"?"green":t.status==="in_progress"?"amber":""}">${t.status.replace("_"," ")}</span><span class="pill">Created ${new Date(t.created).toLocaleString()}</span></div>${t.files?.length?`<p style="margin-top:8px">Attached: ${t.files.map(esc).join(", ")}</p>`:""}${t.result?`<p style="margin-top:8px"><b>Result:</b> ${esc(t.result)}</p>`:""}</div><div class="task-actions"><button class="outline-btn" data-advance-task="${t.id}">Update status</button><button class="danger-btn" data-delete-task="${t.id}">Delete</button></div></article>`).join(""):`<p class="muted">No tasks in this view. Create a delegated task to start a workflow record.</p>`;
}
function renderProjects(){$("#projectsList").innerHTML=data.projects.length?data.projects.map(p=>`<article class="project-card"><div class="task-symbol">▦</div><h3>${esc(p.name)}</h3><p>${esc(p.description||"No description")}</p><div class="project-foot"><span>Created ${new Date(p.created).toLocaleDateString()}</span><button class="text-btn" data-open-project="${esc(p.id)}">Open project chat</button><button class="danger-btn" data-delete-project="${esc(p.id)}">Delete</button></div></article>`).join(""):`<p class="muted">No projects yet. Create a project to group your work.</p>`}
function renderAutomations(){$("#automationsList").innerHTML=data.automations.length?data.automations.map(a=>`<article class="automation-card"><div class="task-card" style="border:0;padding:0;background:none"><div class="task-symbol">⟳</div><div class="task-content"><h3>${esc(a.name)}</h3><p>${esc(a.description)}</p><div class="task-meta"><span class="pill">${esc(a.trigger)}</span><span class="pill ${a.enabled?"green":"amber"}">${a.enabled?"Enabled definition":"Paused"}</span></div></div><div class="task-actions"><button class="outline-btn" data-toggle-auto="${a.id}">${a.enabled?"Pause":"Resume"}</button><button class="danger-btn" data-delete-auto="${a.id}">Delete</button></div></div></article>`).join(""):`<p class="muted">No automation definitions yet.</p>`}
function renderSchedules(){$("#scheduledList").innerHTML=data.schedules.length?data.schedules.map(s=>`<article class="task-card"><div class="task-symbol">◷</div><div class="task-content"><h3>${esc(s.name)}</h3><p>${esc(s.instructions)}</p><div class="task-meta"><span class="pill">${esc(s.when)}</span><span class="pill amber">Not scheduled on server</span></div></div><button class="danger-btn" data-delete-schedule="${s.id}">Delete</button></article>`).join(""):`<p class="muted">No scheduled tasks yet.</p>`}
function renderFiles(){$("#filesList").innerHTML=data.files.length?data.files.map(f=>`<div class="file-row"><div class="file-icon">▤</div><div style="flex:1"><b>${esc(f.name)}</b><small>${esc(f.size)} · Added ${new Date(f.created).toLocaleString()}</small></div><button class="danger-btn" data-delete-file="${f.id}">Remove</button></div>`).join(""):`<p class="muted">No files in this local list. File bytes are not uploaded or stored by this prototype.</p>`}
function renderPlugins(){$("#pluginsList").innerHTML=data.plugins.length?data.plugins.map(p=>`<article class="agent-card"><div class="card-top"><div class="agent-avatar">⊞</div><div><h3>${esc(p.name)}</h3><small>${esc(p.category||"Custom plugin")} · metadata only</small></div></div><p class="card-description">${esc(p.description||"No description")}</p><div class="card-actions"><button class="danger-btn" data-delete-plugin="${p.id}">Remove</button></div></article>`).join(""):`<p class="muted">No plugins configured.</p>`}
function renderRail(){
 $("#railAgents").innerHTML=data.agents.length?data.agents.slice(0,4).map(a=>`<div class="rail-agent"><div class="agent-avatar">${agentIcon(a)}</div><div><b>${esc(a.name)}</b><small>${a.enabled?"Profile enabled":"Disabled"} · not connected</small></div></div>`).join(""):`<p class="empty-small">No agents added yet.</p>`;
 $("#railTasks").innerHTML=data.tasks.length?data.tasks.slice(-4).reverse().map(t=>`<div class="rail-agent"><div class="task-symbol">⇄</div><div><b>${esc(t.title)}</b><small>${t.status.replace("_"," ")}</small></div></div>`).join(""):`<p class="empty-small">Delegated tasks will appear here.</p>`;
}
function openAgent(a=null){
 $("#agentForm").reset();$("#agentDialogTitle").textContent=a?"Edit connection profile":"Add AI connection";
 $("#agentForm").dataset.edit=a?.id||"";
 if(a){$("#agentName").value=a.name;$("#agentEndpoint").value=a.endpoint;$("#agentDescription").value=a.description;$("#agentCapabilities").value=a.capabilities;$("#agentInputs").value=a.inputs;$("#agentOutputs").value=a.outputs;$("#agentLimits").value=a.limits;$("#agentType").value=a.type}
 openDialog("agentDialog");
}
$("#agentForm").addEventListener("submit",e=>{e.preventDefault();const edit=e.currentTarget.dataset.edit;const a={id:edit||id(),name:$("#agentName").value.trim(),endpoint:$("#agentEndpoint").value.trim(),description:$("#agentDescription").value.trim(),capabilities:$("#agentCapabilities").value.trim(),inputs:$("#agentInputs").value.trim(),outputs:$("#agentOutputs").value.trim(),limits:$("#agentLimits").value.trim(),type:$("#agentType").value,enabled:true};if(edit){const old=data.agents.find(x=>x.id===edit);a.enabled=old.enabled;data.agents=data.agents.map(x=>x.id===edit?a:x)}else data.agents.push(a);closeDialog("agentDialog");save();toast("Agent profile saved")});
$("#taskForm").addEventListener("submit",e=>{e.preventDefault();const files=[...$("#taskFiles").files].map(f=>f.name);data.tasks.push({id:id(),title:$("#taskTitle").value.trim(),description:$("#taskDescription").value.trim(),agentId:$("#taskAgent").value,skills:$("#taskSkills").value.trim(),files,status:"queued",created:Date.now()});closeDialog("taskDialog");e.currentTarget.reset();save();toast("Task saved to delegation queue — not sent to an agent")});
function openSimple(mode){
 simpleMode=mode;$("#simpleForm").reset();let title="",eyebrow="WORKSPACE",fields="";
 if(mode==="project"){title="New project";fields=`<label>Project name<input name="name" required placeholder="e.g. 3D car project"></label><label>Description<textarea name="description" rows="3"></textarea></label>`}
 if(mode==="automation"){title="New automation";eyebrow="AUTOMATION DEFINITION";fields=`<label>Automation name<input name="name" required placeholder="Daily trend research"></label><label>What should happen?<textarea name="description" required rows="3" placeholder="Describe the workflow…"></textarea></label><label>Trigger<select name="trigger"><option>Manual</option><option>Every day</option><option>Every week</option><option>On new file</option><option>On chat command</option></select></label>`}
 if(mode==="schedule"){title="Schedule a task";eyebrow="SCHEDULE";fields=`<label>Task name<input name="name" required></label><label>Instructions<textarea name="instructions" rows="3" required></textarea></label><label>When<input name="when" type="datetime-local" required></label>`}
 if(mode==="plugin"){title="Add plugin profile";eyebrow="PLUGIN";fields=`<label>Plugin name<input name="name" required></label><label>Category<input name="category" placeholder="e.g. storage, search"></label><label>Description<textarea name="description" rows="3"></textarea></label>`}
 $("#simpleTitle").textContent=title;$("#simpleEyebrow").textContent=eyebrow;$("#simpleFields").innerHTML=fields;openDialog("simpleDialog");
}
$("#simpleForm").addEventListener("submit",e=>{e.preventDefault();const f=Object.fromEntries(new FormData(e.currentTarget).entries());if(simpleMode==="project")data.projects.push({id:id(),...f,created:Date.now()});if(simpleMode==="automation")data.automations.push({id:id(),...f,enabled:true});if(simpleMode==="schedule")data.schedules.push({id:id(),...f});if(simpleMode==="plugin")data.plugins.push({id:id(),...f});closeDialog("simpleDialog");save();toast("Saved in this browser")});
function addFiles(list){[...list].forEach(f=>data.files.push({id:id(),name:f.name,size:f.size<1024?`${f.size} B`:`${(f.size/1024).toFixed(1)} KB`,created:Date.now()}));save();toast("File names added — file contents are not uploaded")}
$("#libraryFiles").addEventListener("change",e=>addFiles(e.target.files));
$("#chatFiles").addEventListener("change",e=>{[...e.target.files].forEach(file=>attachedChatFiles.push({id:id(),file}));e.target.value="";renderChatAttachments()});
function addMessage(role,content,meta=""){data.messages.push({role,content,meta,created:Date.now()});renderMessages()}
function renderMessages(){const el=$("#messages");el.innerHTML=data.messages.length?data.messages.map(m=>`<div class="message ${m.role}"><span class="msg-meta">${esc(m.meta|| (m.role==="user"?"You":"Workspace"))}</span>${esc(m.content)}</div>`).join(""):`<div class="welcome-card"><div class="welcome-icon">✳</div><h2>Your workspace. Your agents.</h2><p>Cloudflare Workers AI can answer after its model binding is configured. The consent box explains what chat text is sent.</p></div>`;el.scrollTop=el.scrollHeight}
function initializeChatState(){
 data.chats=Array.isArray(data.chats)?data.chats:[];
 if(!data.chats.length){
  data.chats.push({id:"general",title:"General chat",projectId:null,messages:Array.isArray(data.messages)?data.messages:[],created:Date.now(),updated:Date.now()});
 }
 if(!data.chats.some(chat=>!chat.projectId)){
  data.chats.push({id:"general",title:"General chat",projectId:null,messages:[],created:Date.now(),updated:Date.now()});
 }
 let active=data.chats.find(chat=>chat.id===data.activeChatId);
 if(!active)active=data.chats.find(chat=>!chat.projectId)||data.chats[0];
 if(!active){
  active={id:"general",title:"General chat",projectId:null,messages:[],created:Date.now(),updated:Date.now()};
  data.chats.push(active);
 }
 data.activeChatId=active.id;
 data.messages=Array.isArray(active.messages)?active.messages:[];
 active.messages=data.messages;
 updateChatHeader();
}
function activeChat(){return data.chats.find(chat=>chat.id===data.activeChatId)}
function saveActiveChat(){
 const chat=activeChat();
 if(!chat)return;
 chat.messages=data.messages;
 chat.updated=Date.now();
}
function updateChatHeader(){
 const chat=activeChat();
 const project=data.projects.find(item=>item.id===chat?.projectId);
 $("#chatTitle").textContent=project?`${project.name} · Chat`:"What are we building today?";
 const context=project?`Project conversation · ${project.description||"This chat history is saved with this project."}`:"General conversation";
 $("#chatContext").textContent=`${context} · Chat replies use Cloudflare Workers AI.`;
}
function openProjectChat(projectId){
 const project=data.projects.find(item=>item.id===projectId);
 if(!project)return;
 saveActiveChat();
 let chat=data.chats.find(item=>item.projectId===project.id);
 if(!chat){
  chat={id:id(),title:`${project.name} chat`,projectId:project.id,messages:[],created:Date.now(),updated:Date.now()};
  data.chats.push(chat);
 }
 data.activeChatId=chat.id;
 data.messages=Array.isArray(chat.messages)?chat.messages:[];
 updateChatHeader();
 save();
 renderMessages();
 showView("chat");
}
function appendMessageToChat(chatId,role,content,meta=""){
 const chat=data.chats.find(item=>item.id===chatId);
 if(!chat)return;
 chat.messages=Array.isArray(chat.messages)?chat.messages:[];
 chat.messages.push({role,content,meta,created:Date.now()});
 chat.updated=Date.now();
 if(data.activeChatId===chatId){data.messages=chat.messages;renderMessages()}
 save();
}
$("#chatForm").addEventListener("submit",async e=>{
 e.preventDefault();
 const prompt=$("#chatInput").value.trim();
 if(!prompt||chatRequestInProgress)return;
 const consent=$("#aiConsent");
 const consentError=$("#aiConsentError");
 if(prompt.length>4000){consentError.textContent="Keep each prompt to 4,000 characters or fewer.";return}
 if(!consent.checked){consentError.textContent="Check the consent box before sending chat text to Cloudflare Workers AI.";return}
 consentError.textContent="";
 const chatId=data.activeChatId;
 const history=data.messages.filter(message=>["user","assistant"].includes(message.role)&&typeof message.content==="string").slice(-11);
 let contextLength=prompt.length;
 const context=[];
 for(let index=history.length-1;index>=0;index--){
  const message=history[index];
  const content=message.content.trim();
  if(!content||content.length>4000||contextLength+content.length>20000)continue;
  context.unshift({role:message.role,content});
  contextLength+=content.length;
 }
 const messages=context;
 messages.push({role:"user",content:prompt});
 addMessage("user",prompt,"You");
 if(attachedChatFiles.length){
  addMessage("system","Attachments are not uploaded or sent to Cloudflare Workers AI.","Attachment notice");
  attachedChatFiles=[];
  renderChatAttachments();
 }
 $("#chatInput").value="";
 save();
 chatRequestInProgress=true;
 const submit=$("#chatForm button[type=submit]");
 submit.disabled=true;
 submit.textContent="Thinking…";
 $("#clearChatBtn").disabled=true;
 try{
  const result=await api("/api/ai/chat",{method:"POST",body:JSON.stringify({messages})});
  if(!result.response.ok){
   appendMessageToChat(chatId,"system",result.data.error||"Cloudflare AI request failed.","AI notice");
   return;
  }
  if(typeof result.data.reply!=="string"||!result.data.reply.trim()){
   appendMessageToChat(chatId,"system","Cloudflare AI returned an invalid response. Your message is saved; try again.","AI notice");
   return;
  }
  appendMessageToChat(chatId,"assistant",result.data.reply,"Cloudflare AI");
 }catch{
  appendMessageToChat(chatId,"system","Could not reach the AI service. Your message is saved; check the Worker setup and try again.","AI notice");
 }finally{
  chatRequestInProgress=false;
  submit.disabled=false;
  submit.textContent="Send ↑";
  $("#clearChatBtn").disabled=false;
 }
});
function updateModelAgreementButton(){
 const accepted=$("#aiLicenseConsent").checked&&$("#aiRegionConsent").checked;
 $("#acceptAiModelBtn").disabled=modelAgreementInProgress||modelAgreementAccepted||!accepted;
}
$("#aiLicenseConsent").addEventListener("change",updateModelAgreementButton);
$("#aiRegionConsent").addEventListener("change",updateModelAgreementButton);
$("#acceptAiModelBtn").addEventListener("click",async()=>{
 if(modelAgreementInProgress||modelAgreementAccepted||!$("#aiLicenseConsent").checked||!$("#aiRegionConsent").checked)return;
 const status=$("#aiSetupStatus");
 status.classList.remove("error");
 status.textContent="Sending the one-time model setup request…";
 modelAgreementInProgress=true;
 updateModelAgreementButton();
 try{
  const result=await api("/api/ai/accept-model",{method:"POST",body:JSON.stringify({licenseAccepted:true,regionEligible:true})});
  if(!result.response.ok){
   status.classList.add("error");
   status.textContent=result.data.error||"Cloudflare could not complete the model setup.";
   return;
  }
  modelAgreementAccepted=true;
  status.textContent="Model setup succeeded. You can now test chat with a harmless prompt.";
 }catch{
  status.classList.add("error");
  status.textContent="Could not reach the Worker. Check your connection and try again.";
 }finally{
  modelAgreementInProgress=false;
  updateModelAgreementButton();
 }
});
$("#clearChatBtn").addEventListener("click",()=>{if(confirm("Clear this conversation's history?")){data.messages=[];saveActiveChat();save();renderMessages()}});
$("#newChatBtn").addEventListener("click",()=>{saveActiveChat();let chat=data.chats.find(item=>!item.projectId);if(!chat){chat={id:"general",title:"General chat",projectId:null,messages:[],created:Date.now(),updated:Date.now()};data.chats.push(chat)}data.activeChatId=chat.id;data.messages=[];chat.messages=[];updateChatHeader();save();renderMessages();showView("chat")});
$("#addAgentBtn").onclick=()=>openAgent();$("#newTaskBtn").onclick=()=>openDialog("taskDialog");$("#newProjectBtn").onclick=()=>openSimple("project");$("#newAutomationBtn").onclick=()=>openSimple("automation");$("#newScheduleBtn").onclick=()=>openSimple("schedule");$("#addPluginBtn").onclick=()=>openSimple("plugin");
$$("[data-close]").forEach(b=>b.addEventListener("click",()=>closeDialog(b.dataset.close)));
document.addEventListener("click",e=>{
 const b=e.target.closest("button");if(!b)return;
  if(b.dataset.removeChatFile){attachedChatFiles=attachedChatFiles.filter(item=>item.id!==b.dataset.removeChatFile);renderChatAttachments();return}
 if(b.dataset.view)showView(b.dataset.view);if(b.dataset.go)showView(b.dataset.go);
 if(b.dataset.editAgent)openAgent(data.agents.find(a=>a.id===b.dataset.editAgent));
 if(b.dataset.toggleAgent){const a=data.agents.find(x=>x.id===b.dataset.toggleAgent);a.enabled=!a.enabled;save();toast("Profile status updated")}
 if(b.dataset.deleteAgent){if(confirm("Remove this agent profile? Existing task records will remain.")){data.agents=data.agents.filter(a=>a.id!==b.dataset.deleteAgent);save()}}
 if(b.dataset.advanceTask){const t=data.tasks.find(x=>x.id===b.dataset.advanceTask);const states=["queued","in_progress","completed"];t.status=states[(states.indexOf(t.status)+1)%3];if(t.status==="completed")t.result="Marked completed manually in prototype; no agent output was verified.";save()}
 if(b.dataset.deleteTask){if(confirm("Delete this task record?")){data.tasks=data.tasks.filter(t=>t.id!==b.dataset.deleteTask);save()}}
 if(b.dataset.openProject){openProjectChat(b.dataset.openProject)}
 if(b.dataset.deleteProject){if(confirm("Delete this project and its project chats?")){const projectId=b.dataset.deleteProject;data.projects=data.projects.filter(p=>p.id!==projectId);data.chats=data.chats.filter(chat=>chat.projectId!==projectId);if(activeChat()?.projectId===projectId){data.activeChatId="general";data.messages=data.chats.find(chat=>chat.id==="general")?.messages||[];updateChatHeader();renderMessages()}save()}}
 if(b.dataset.toggleAuto){const a=data.automations.find(x=>x.id===b.dataset.toggleAuto);a.enabled=!a.enabled;save()}
 if(b.dataset.deleteAuto){if(confirm("Delete this automation definition?")){data.automations=data.automations.filter(a=>a.id!==b.dataset.deleteAuto);save()}}
 if(b.dataset.deleteSchedule){data.schedules=data.schedules.filter(s=>s.id!==b.dataset.deleteSchedule);save()}
 if(b.dataset.deleteFile){data.files=data.files.filter(f=>f.id!==b.dataset.deleteFile);save()}
 if(b.dataset.deletePlugin){data.plugins=data.plugins.filter(p=>p.id!==b.dataset.deletePlugin);save()}
 if(b.dataset.taskFilter){taskFilter=b.dataset.taskFilter;$$("[data-task-filter]").forEach(x=>x.classList.toggle("active",x===b));renderTasks()}
});
$("#agentSearch").addEventListener("input",renderDirectory);
$("#chatAgentSelect").addEventListener("change",()=>{const a=data.agents.find(x=>x.id===$("#chatAgentSelect").value);$("#chatAgentHint").textContent=a?`${a.name} is a saved profile; it is not routed to chat yet.`:"Chat replies use Cloudflare Workers AI; saved profiles are not routed yet."});
$("#menuBtn").onclick=()=>$("#sidebar").classList.toggle("open");
let csrfToken = "";
async function api(path, options = {}) {
  const headers = new Headers(options.headers || {});
  if (["POST","PUT","PATCH","DELETE"].includes((options.method || "GET").toUpperCase()) && csrfToken) headers.set("X-Orbit-CSRF", csrfToken);
  if (options.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  const response = await fetch(path, { ...options, headers, credentials: "same-origin" });
  const data = await response.json().catch(() => ({}));
  return { response, data };
}
async function refreshCsrf() {
  const result = await api("/api/auth/csrf");
  if (result.response.ok) csrfToken = result.data.csrfToken || "";
}
async function restoreWorkspace(){
  try{
    const result=await api("/api/workspace");
    if(!result.response.ok){toast(result.data.error||"Could not load cloud workspace.");return}
    if(result.data.data){
      data={...defaultData,...result.data.data};
      initializeChatState();
      localStorage.setItem(KEY,JSON.stringify(data));
      initializeChatState();renderAll();renderMessages();
      return;
    }
    const hasLocalData=Object.values(data).some(value=>Array.isArray(value)&&value.length>0);
    if(hasLocalData)await syncWorkspace();
  }catch{
    toast("Cloud workspace could not be reached. Your browser copy is still available.");
  }
}
async function syncWorkspace(){
  if(!authenticated)return;
  if(workspaceSyncInProgress){workspaceSyncPending=true;return}
  workspaceSyncInProgress=true;
  try{
    do{
      workspaceSyncPending=false;
      const snapshot=JSON.stringify(data);
      const result=await api("/api/workspace",{method:"PUT",body:JSON.stringify({data:JSON.parse(snapshot)})});
      if(!result.response.ok){toast(result.data.error||"Cloud save failed. Your browser copy is still available.");break}
      if(snapshot!==JSON.stringify(data))workspaceSyncPending=true;
    }while(workspaceSyncPending);
  }catch{
    toast("Cloud save failed. Your browser copy is still available.");
  }finally{
    workspaceSyncInProgress=false;
  }
}
$("#logoutBtn").onclick=async()=>{
  await api("/api/auth/logout", { method:"POST" });
  authenticated=false;
  $("#app").classList.add("hidden");
  $("#loginScreen").classList.remove("hidden");
  $("#password").value="";
  await refreshCsrf();
};
$("#helpBtn").onclick=()=>alert("This is a frontend-only prototype. It does not connect to AI, upload files, execute plugins or run schedules. See README.md for the backend and connector architecture.");
$("#loginForm").addEventListener("submit",async e=>{
  e.preventDefault();
  $("#loginError").textContent="";
  const submit = e.currentTarget.querySelector('button[type="submit"]');
  submit.disabled=true;
  const result=await api("/api/auth/login",{method:"POST",body:JSON.stringify({username:$("#username").value, password:$("#password").value})});
  submit.disabled=false;
  if(result.response.ok){
    csrfToken=result.data.csrfToken||csrfToken;
    $("#password").value="";
    authenticated=true;
    await restoreWorkspace();
    $("#loginScreen").classList.add("hidden");
    $("#app").classList.remove("hidden");
    renderAll();
    renderMessages();
  }else{
    $("#loginError").textContent=result.data.error||"Sign-in failed.";
  }
});
async function bootAuth(){
  await refreshCsrf();
  const result=await api("/api/auth/me");
  if(result.response.ok){
    authenticated=true;
    await restoreWorkspace();
    $("#loginScreen").classList.add("hidden");
    $("#app").classList.remove("hidden");
  }else{
    $("#app").classList.add("hidden");
    $("#loginScreen").classList.remove("hidden");
  }
}
renderAll();renderMessages();
bootAuth();
