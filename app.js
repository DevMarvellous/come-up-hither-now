(() => {
  "use strict";
  const DEADLINE = "2027-03-01";
  const DB_NAME = "come-up-hither-now";
  const DB_VERSION = 1;
  const $ = (s) => document.querySelector(s);
  const $$ = (s) => [...document.querySelectorAll(s)];
  let db;
  let state;
  let toastTimer;

  const todayISO = () => {
    const d = new Date();
    return [d.getFullYear(), String(d.getMonth()+1).padStart(2,"0"), String(d.getDate()).padStart(2,"0")].join("-");
  };
  const dateLabel = (iso, opts={month:"short",day:"numeric",year:"numeric"}) =>
    new Date(iso+"T12:00:00").toLocaleDateString(undefined,opts);
  const clamp = (n,min,max) => Math.min(max,Math.max(min,Number(n)||0));
  const fmt = (n) => Number(n||0).toLocaleString(undefined,{maximumFractionDigits:2});
  const escapeHTML = (value) => String(value ?? "").replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;").replaceAll("'","&#39;");
  const openDB = () => new Promise((resolve,reject) => {
    const req = indexedDB.open(DB_NAME,DB_VERSION);
    req.onupgradeneeded = () => {
      const d = req.result;
      if(!d.objectStoreNames.contains("app")) d.createObjectStore("app");
      if(!d.objectStoreNames.contains("records")) d.createObjectStore("records",{keyPath:"date"});
    };
    req.onsuccess=()=>resolve(req.result);
    req.onerror=()=>reject(req.error);
  });
  const get = (store,key) => new Promise((resolve,reject)=>{
    const tx=db.transaction(store,"readonly"), req=tx.objectStore(store).get(key);
    req.onsuccess=()=>resolve(req.result); req.onerror=()=>reject(req.error);
  });
  const put = (store,value,key) => new Promise((resolve,reject)=>{
    const tx=db.transaction(store,"readwrite");
    const req=key===undefined?tx.objectStore(store).put(value):tx.objectStore(store).put(value,key);
    tx.oncomplete=()=>resolve(req.result); tx.onerror=()=>reject(tx.error);
  });
  const remove = (store,key) => new Promise((resolve,reject)=>{
    const tx=db.transaction(store,"readwrite"); tx.objectStore(store).delete(key);
    tx.oncomplete=resolve; tx.onerror=()=>reject(tx.error);
  });
  const allRecords = () => new Promise((resolve,reject)=>{
    const req=db.transaction("records","readonly").objectStore("records").getAll();
    req.onsuccess=()=>resolve(req.result||[]); req.onerror=()=>reject(req.error);
  });
  const saveState = async () => put("app",state,"state");
  const showToast = (msg) => {
    const el=$("#toast"); el.textContent=msg; el.classList.add("show");
    clearTimeout(toastTimer); toastTimer=setTimeout(()=>el.classList.remove("show"),2600);
  };
  const getRecords = async () => (await allRecords()).sort((a,b)=>a.date.localeCompare(b.date));
  const sum = (records,key) => records.reduce((n,r)=>n+(Number(r[key])||0),0);
  const dayDiff = (a,b) => Math.max(0,Math.ceil((new Date(b+"T00:00:00")-new Date(a+"T00:00:00"))/86400000));
  const pct = (n,t) => t>0?Math.min(100,Math.round(n/t*100)):0;
  const challengeEnd = () => state?.challenge?.end_date || DEADLINE;
  const challengeActive = () => todayISO()<=challengeEnd() && todayISO()>=state.challenge.start_date;

  async function init(){
    db=await openDB();
    if("serviceWorker" in navigator) navigator.serviceWorker.register("./sw.js").catch(()=>{});
    state=await get("app","state");
    $("#year").textContent=new Date().getFullYear();
    bindNavigation();
    if(!state){ $("#onboarding").classList.remove("hidden"); $("#page-dashboard").classList.add("hidden"); return; }
    if(!state.settings) state.settings={reminders:false,reminderTime:"20:00"};
    if(!state.challengeHistory) state.challengeHistory=[];
    await saveState();
    renderAll();
    checkReminder();
  }

  function bindNavigation(){
    $$("[data-page]").forEach(btn=>btn.addEventListener("click",e=>{
      e.preventDefault(); navigate(btn.dataset.page);
    }));
    $("#menu-toggle").addEventListener("click",()=>{
      const nav=$("#main-nav"); nav.classList.toggle("open");
      $("#menu-toggle").setAttribute("aria-expanded",nav.classList.contains("open"));
    });
    $("#setup-form").addEventListener("submit",async e=>{
      e.preventDefault();
      const f=new FormData(e.currentTarget), start=todayISO();
      if(start>DEADLINE){showToast("This challenge has ended. Please wait for the next challenge.");return;}
      state={
        profile:{display_name:String(f.get("displayName")).trim()},
        challenge:{start_date:start,end_date:DEADLINE,targets:{
          disciples:clamp(f.get("targetDisciples"),0,100000),
          evangelised:clamp(f.get("targetEvangelised"),0,1000000),
          prayer_hours_daily:clamp(f.get("targetPrayer"),0,24),
          bible_chapters_daily:clamp(f.get("targetChapters"),0,1000)
        }},
        current_disciples:0,settings:{reminders:false,reminderTime:"20:00"},challengeHistory:[]
      };
      await saveState();
      $("#onboarding").classList.add("hidden");
      $("#page-dashboard").classList.remove("hidden");
      renderAll(); navigate("dashboard"); showToast("Your challenge has started.");
    });
    $("#export-json").addEventListener("click",()=>exportBackup("json"));
    $("#export-txt").addEventListener("click",()=>exportBackup("txt"));
    $("#export-from-settings").addEventListener("click",()=>exportBackup("json"));
    $("#import-file").addEventListener("change",importBackup);
    $("#print-report").addEventListener("click",async()=>{await renderReports();navigate("reports");window.print();});
    $("#reminder-toggle").addEventListener("change",toggleReminder);
    $("#reminder-time").addEventListener("change",async e=>{state.settings.reminderTime=e.target.value;await saveState();showToast("Reminder time saved.");});
    $$(".donation-action").forEach(b=>b.addEventListener("click",()=>showToast("Donation details will be added soon.")));
  }
  function navigate(page){
    $$(".page").forEach(p=>p.classList.add("hidden"));
    const target=$("#page-"+page); if(target) target.classList.remove("hidden");
    $$(".nav-link").forEach(b=>b.classList.toggle("active",b.dataset.page===page));
    $("#main-nav").classList.remove("open");
    $("#main-content").focus({preventScroll:true});
    if(page==="reports") renderReports();
    if(page==="settings") renderSettings();
    if(page==="dashboard") renderDashboard();
    window.scrollTo({top:0,behavior:"smooth"});
  }
  async function renderAll(){renderDashboard();renderSettings();await renderReports();}
  async function renderDashboard(){
    const records=await getRecords(), today=todayISO(), record=records.find(r=>r.date===today);
    $("#user-name").textContent=state.profile.display_name;
    $("#today-label").textContent=new Date().toLocaleDateString(undefined,{weekday:"long",month:"long",day:"numeric"}).toUpperCase();
    $("#days-left").textContent=dayDiff(today,challengeEnd());
    const totalEv=sum(records,"evangelised"), totalConv=sum(records,"converted"), totalPrayer=sum(records,"prayer_hours"), totalChapters=sum(records,"chapters");
    const target=state.challenge.targets;
    const progressItems=[
      ["People evangelised",totalEv,target.evangelised],
      ["Disciples",state.current_disciples,target.disciples],
      ["Prayer hours",totalPrayer,target.prayer_hours_daily*(dayDiff(state.challenge.start_date,challengeEnd())+1)],
      ["Bible chapters",totalChapters,target.bible_chapters_daily*(dayDiff(state.challenge.start_date,challengeEnd())+1)]
    ];
    $("#challenge-progress").innerHTML='<div class="progress-head"><div><span class="eyebrow">CHALLENGE PROGRESS</span><h2>Keep moving forward</h2></div><strong>'+dayDiff(today,DEADLINE)+' days left</strong></div>'+
      progressItems.map(([name,n,t])=>'<div class="progress-head"><span class="progress-caption">'+name+'</span><strong>'+fmt(n)+' / '+fmt(t)+'</strong></div><div class="progress-track"><div class="progress-fill" style="width:'+pct(n,t)+'%"></div></div>').join("");
    $("#record-status").textContent=record?"Submitted · Locked":"Not submitted";
    $("#record-status").classList.toggle("done",!!record);
    const canSubmit=!record && challengeActive();
    $("#daily-entry").innerHTML=record?
      '<div class="locked-message">Your entry for '+dateLabel(today)+' has been submitted and locked. You cannot edit previous days.</div><div class="daily-fields" style="margin-top:14px">'+metricDisplay("People evangelised",record.evangelised)+metricDisplay("People converted",record.converted)+metricDisplay("Prayer hours",record.prayer_hours)+metricDisplay("Bible chapters",record.chapters)+'</div>':
      canSubmit?'<form id="daily-form"><div class="daily-fields">'+metricInput("evangelised","People evangelised","0","Whole number")+metricInput("converted","People converted","0","Whole number")+metricInput("prayer_hours","Prayer hours","0","Hours today")+metricInput("chapters","Bible chapters","0","Chapters read")+'</div><div class="daily-actions"><span class="fine-print">Submit once today. Your entry locks after submission.</span><button class="button button-primary" type="submit">Submit today's record →</button></div></form>':
      '<div class="empty-state">This challenge is not active today. You can review your saved reports and export your data.</div>';
    const form=$("#daily-form");
    if(form) form.addEventListener("submit",async e=>{
      e.preventDefault();const data=new FormData(form);
      const values={date:today,evangelised:clamp(data.get("evangelised"),0,100000),converted:clamp(data.get("converted"),0,100000),prayer_hours:clamp(data.get("prayer_hours"),0,24),chapters:clamp(data.get("chapters"),0,1000),submitted_at:new Date().toISOString()};
      if(values.converted>values.evangelised){showToast("Conversions cannot exceed people evangelised today.");return;}
      if(await get("records",today)){showToast("Today's entry is already locked.");return;}
      await put("records",values);renderDashboard();renderReports();showToast("Today's record saved and locked.");
    });
    $("#disciples-card").innerHTML='<div><span class="eyebrow">CURRENT DISCIPLE COUNT</span><div class="disciple-count">'+fmt(state.current_disciples)+'</div><span class="fine-print">Target: '+fmt(target.disciples)+' disciples</span></div><div class="stepper"><button id="disc-minus" aria-label="Remove one disciple">−</button><button id="disc-plus" aria-label="Add one disciple">+</button></div>';
    $("#disc-plus").addEventListener("click",async()=>{state.current_disciples++;await saveState();renderDashboard();});
    $("#disc-minus").addEventListener("click",async()=>{state.current_disciples=Math.max(0,state.current_disciples-1);await saveState();renderDashboard();});
    $("#stats-grid").innerHTML=[
      ["People evangelised",totalEv,"People reached"],
      ["People converted",totalConv,"Accepted Christ"],
      ["Prayer hours",fmt(totalPrayer),"Hours recorded"],
      ["Bible chapters",totalChapters,"Chapters completed"]
    ].map(([label,n,sub])=>'<div class="stat-card"><span>'+label+'</span><strong>'+n+'</strong><small>'+sub+'</small></div>').join("");
  }
  function metricInput(name,label,placeholder,hint){return '<div class="metric-field"><label for="'+name+'">'+label+'</label><input id="'+name+'" name="'+name+'" type="number" min="0" '+(name==="prayer_hours"?'max="24" step="0.25"':'step="1"')+' placeholder="'+placeholder+'" value="0" required><small>'+hint+'</small></div>';}
  function metricDisplay(label,value){return '<div class="metric-field"><label>'+label+'</label><strong style="font-size:24px;color:var(--forest)">'+fmt(value)+'</strong></div>';}

  async function renderReports(){
    if(!state)return;
    const records=await getRecords(), totalDays=dayDiff(state.challenge.start_date,challengeEnd())+1;
    const start=new Date(state.challenge.start_date+"T12:00:00"), weeks=[];
    for(let i=0;i<totalDays;i+=7){
      const a=new Date(start);a.setDate(a.getDate()+i);
      const b=new Date(start);b.setDate(b.getDate()+Math.min(i+6,totalDays-1));
      const from=a.toISOString().slice(0,10),to=b.toISOString().slice(0,10);
      const rs=records.filter(r=>r.date>=from&&r.date<=to);
      weeks.push({from,to,rs});
    }
    const totals={evangelised:sum(records,"evangelised"),converted:sum(records,"converted"),prayer:sum(records,"prayer_hours"),chapters:sum(records,"chapters")};
    const target=state.challenge.targets;
    let html='<div class="panel report-week"><span class="eyebrow">CHALLENGE SUMMARY</span><h2>'+escapeHTML(state.profile.display_name)+'’s progress</h2><p class="muted">'+dateLabel(state.challenge.start_date)+' – '+dateLabel(challengeEnd())+'</p><div class="stats-grid">'+
      [["Evangelised",totals.evangelised],["Converted",totals.converted],["Prayer hours",fmt(totals.prayer)],["Bible chapters",totals.chapters]].map(([k,v])=>'<div class="stat-card"><span>'+k+'</span><strong>'+v+'</strong></div>').join("")+'</div><p class="fine-print">Current disciples: '+state.current_disciples+' · Days with submitted records: '+records.length+' / '+totalDays+'</p></div>';
    html+='<div class="section-heading"><div><span class="eyebrow">WEEK BY WEEK</span><h2>Weekly reports</h2></div></div>';
    html+=weeks.map((w,i)=>{
      const t={evangelised:sum(w.rs,"evangelised"),converted:sum(w.rs,"converted"),prayer:sum(w.rs,"prayer_hours"),chapters:sum(w.rs,"chapters")};
      const dayCount=w.rs.length;
      const bars=[["People evangelised",t.evangelised],["People converted",t.converted],["Prayer hours",t.prayer],["Bible chapters",t.chapters]];
      return '<article class="panel report-week"><span class="eyebrow">WEEK '+(i+1)+' · '+dayCount+' DAYS LOGGED</span><h2>'+dateLabel(w.from,{month:"short",day:"numeric"})+' – '+dateLabel(w.to,{month:"short",day:"numeric",year:"numeric"})+'</h2>'+
        (dayCount?'<div class="report-bars">'+bars.map(([name,val])=>'<div class="report-bar-row"><span>'+name+'</span><div class="report-bar-track"><div class="report-bar-fill" style="width:'+Math.min(100,val/(Math.max(1,...bars.map(x=>x[1])))*100)+'%"></div></div><strong>'+fmt(val)+'</strong></div>').join("")+'</div>':'<div class="empty-state">No daily records submitted this week.</div>')+
        '<p class="fine-print">Converted: '+t.converted+' · Evangelism: '+t.evangelised+' · Prayer: '+fmt(t.prayer)+' hours · Scripture: '+t.chapters+' chapters</p></article>';
    }).join("");
    if(todayISO()>challengeEnd()) html+='<article class="panel report-week"><span class="eyebrow">CHALLENGE COMPLETE</span><h2>Your final report is ready.</h2><p class="muted">Export or print your final progress. You can start another challenge in a future version of the app.</p></article>';
    $("#reports-content").innerHTML=html;
  }
  function renderSettings(){
    if(!state)return;
    $("#reminder-toggle").checked=!!state.settings.reminders;
    $("#reminder-time").value=state.settings.reminderTime||"20:00";
    $("#challenge-info").innerHTML=[
      ["Challenge started",dateLabel(state.challenge.start_date)],
      ["Challenge deadline",dateLabel(DEADLINE)],
      ["Target disciples",state.challenge.targets.disciples],
      ["People to evangelise",state.challenge.targets.evangelised],
      ["Daily prayer target",state.challenge.targets.prayer_hours_daily+" hours"],
      ["Daily Bible target",state.challenge.targets.bible_chapters_daily+" chapters"]
    ].map(([k,v])=>'<div class="info-item"><small>'+k+'</small><strong>'+v+'</strong></div>').join("");
  }
  async function toggleReminder(e){
    if(e.target.checked){
      if(!("Notification" in window)){e.target.checked=false;$("#reminder-status").textContent="This browser does not support notifications.";return;}
      const permission=await Notification.requestPermission();
      if(permission!=="granted"){e.target.checked=false;$("#reminder-status").textContent="Notification permission was not granted.";return;}
    }
    state.settings.reminders=e.target.checked;await saveState();
    $("#reminder-status").textContent=e.target.checked?"Reminders enabled while the app is active. Background delivery is not guaranteed.":"Reminders are off.";
    if(e.target.checked) checkReminder();
    showToast(e.target.checked?"Reminder preference saved.":"Reminders turned off.");
  }
  function checkReminder(){
    if(!state.settings.reminders||!("Notification" in window)||Notification.permission!=="granted")return;
    const [h,m]=(state.settings.reminderTime||"20:00").split(":").map(Number);
    const now=new Date(), key="reminder-"+todayISO();
    if(now.getHours()===h&&now.getMinutes()>=m&&!sessionStorage.getItem(key)){
      new Notification("Come Up Hither NOW!",{body:"Take a moment to record today's prayer, Scripture and evangelism."});
      sessionStorage.setItem(key,"1");
    }
    setTimeout(checkReminder,60000);
  }

  async function buildBackup(){
    const records=await getRecords();
    return {
      app:"Come Up Hither NOW!",
      format:"come-up-hither-now",
      format_version:1,
      exported_at:new Date().toISOString(),
      profile:state.profile,
      challenge:state.challenge,
      current_disciples:state.current_disciples,
      settings:state.settings,
      challenge_history:state.challengeHistory||[],
      daily_records:records
    };
  }
  function download(content,name,type){
    const blob=new Blob([content],{type}),url=URL.createObjectURL(blob),a=document.createElement("a");
    a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();URL.revokeObjectURL(url);
  }
  async function exportBackup(ext){
    const data=await buildBackup(),stamp=todayISO();
    const content=JSON.stringify(data,null,2);
    download(content,"come-up-hither-backup-"+stamp+"."+ext,ext==="txt"?"text/plain":"application/json");
    showToast("Your "+ext.toUpperCase()+" backup has been downloaded.");
  }
  async function importBackup(e){
    const file=e.target.files[0];if(!file)return;
    try{
      const parsed=JSON.parse(await file.text());
      if(parsed.format!=="come-up-hither-now"||parsed.format_version!==1||!parsed.profile||!parsed.challenge||!Array.isArray(parsed.daily_records))throw new Error("This file is not a supported Come Up Hither NOW! backup.");
      if(!confirm("Importing this backup will replace the progress currently stored on this device. Continue?"))return;
      const records=parsed.daily_records;
      const seen=new Set();
      for(const r of records){
        if(!/^\d{4}-\d{2}-\d{2}$/.test(r.date)||seen.has(r.date))throw new Error("The backup contains an invalid or duplicate daily record.");
        seen.add(r.date);
        for(const k of ["evangelised","converted","prayer_hours","chapters"])if(!Number.isFinite(Number(r[k]))||Number(r[k])<0)throw new Error("The backup contains invalid daily values.");
        if(Number(r.converted)>Number(r.evangelised))throw new Error("A record has more conversions than people evangelised.");
      }
      state={profile:parsed.profile,challenge:parsed.challenge,current_disciples:Math.max(0,Number(parsed.current_disciples)||0),settings:parsed.settings||{reminders:false,reminderTime:"20:00"},challengeHistory:parsed.challenge_history||[]};
      const old=await getRecords();for(const r of old)await remove("records",r.date);
      await saveState();for(const r of records)await put("records",r);
      $("#import-status").textContent="Backup imported successfully.";
      $("#onboarding").classList.add("hidden");$("#page-dashboard").classList.remove("hidden");renderAll();navigate("dashboard");showToast("Backup restored.");
    }catch(err){$("#import-status").textContent=err.message||"Could not import this file.";showToast("Import failed. Check the selected file.");}
    finally{e.target.value="";}
  }
  window.addEventListener("online",()=>{});
  init().catch(err=>{console.error(err);showToast("The app could not open its local database. Try another browser.");});
})();