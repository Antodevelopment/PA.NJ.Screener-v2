"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import {ContactCard,owner,useBook} from "./owners";
import {refine,tenth} from "./ranking";
import {Research,rating,reviewKey,type Checks,type Evidence} from "./research";
import refreshStatus from "./data/refresh-status.json";

type ScoreKey = "underutilization" | "regulatory" | "motivation" | "fit" | "intelligence";
type Stage = "new" | "screening" | "pipeline" | "passed";
type Parcel = Evidence & {
  id:string; addedOn?:string; addedBy?:string; phone?:string; email?:string; owner:string; ownerType:string; address:string; mailing:string; lot:number; building:number;
  year:number; land:number; improvement:number; zoning:string; flags:string[]; delinquency:string; approvals:string;
  factors:Record<ScoreKey,number>; reason:string; angle:string; status:string;
  state?:string; county?:string; sourceName?:string; sourceUrl?:string; sourceDate?:string; sourceChecked?:string; sourceNote?:string;
};
type OutreachLog = { id?:number; date:string; parcel:string; method:string; response:string; motivation:string; next:string; rating:number };
type Workflow = { parcelId:string; stage:Stage; nextAction:string; updatedAt:string };
type WorkflowMap = Record<string,Workflow>;

const currentYear=Number(refreshStatus.lastChecked.slice(0,4));
const scoreKeys:ScoreKey[] = ["underutilization","regulatory","motivation","fit","intelligence"];
const labels:Record<ScoreKey,string> = {
  underutilization:"Underutilization", regulatory:"Development feasibility", motivation:"Owner friction / motivation",
  fit:"Relative affordability", intelligence:"Outreach intelligence",
};
const factorHelp:Record<ScoreKey,string> = {
  underutilization:"60% land share of assessed value + 40% lot size percentile among tracked county sites. Missing size scores 50.",
  regulatory:"Unverified starts at 40. Add 20 per clear check for zoning, environmental conditions and access. A constraint sets this factor to 5.",
  motivation:"20+ year deed, county owner signals and +15 for manually confirmed arrears. No inferred willingness to sell.",
  fit:"Lower total assessments score higher within the tracked county group. Ties share the average rank. Assessments are not asking prices.",
  intelligence:"Your owner feedback: ratings 1–5 map to 10, 30, 50, 75 and 95",
};
const initialWeights:Record<ScoreKey,number> = { underutilization:30, regulatory:25, motivation:20, fit:15, intelligence:10 };
const ratingToIntelligence:Record<number,number> = { 1:10, 2:30, 3:50, 4:75, 5:95 };

function displayDate(value:string) {
  return new Date(`${value}T12:00:00`).toLocaleDateString("en-US",{month:"short",day:"numeric",year:"numeric"});
}

function added(p:Parcel){
  return p.addedOn ? "Added "+displayDate(p.addedOn) : "Added by "+displayDate(p.addedBy||refreshStatus.lastChecked);
}

function MapLink({site}:{site:Parcel}){
  return <a className="siteMap" href={"https://www.google.com/maps/search/?api=1&query="+encodeURIComponent(site.address)} target="_blank" rel="noreferrer" title="Open site in Google Maps" aria-label={site.address+" — open Google Maps"}>{site.address} ↗</a>
}

function money(value:number) {
  return new Intl.NumberFormat("en-US",{style:"currency",currency:"USD",maximumFractionDigits:0}).format(value);
}

function propertyTown(parcel:Parcel) {
  if(parcel.municipality) return parcel.municipality;
  const parts=parcel.address.split(",").map(part=>part.trim()).filter(Boolean);
  return parts.length>=3?parts[parts.length-3]:parcel.address;
}

function parcelLogs(parcelId:string, logs:OutreachLog[]) {
  return logs.filter(log => log.parcel === parcelId);
}

function outreachIntelligence(parcelId:string, logs:OutreachLog[]) {
  const history = parcelLogs(parcelId,logs);
  if (!history.length) return 50;
  return Math.round(history.reduce((sum,log)=>sum+ratingToIntelligence[log.rating],0)/history.length);
}

function factorValue(parcel:Parcel, key:ScoreKey, logs:OutreachLog[]) {
  return key === "intelligence" ? outreachIntelligence(parcel.id,logs) : parcel.factors[key];
}

function score(parcel:Parcel, weights:Record<ScoreKey,number>, logs:OutreachLog[]) {
  return tenth(scoreKeys.reduce((sum,key)=>sum+factorValue(parcel,key,logs)*weights[key],0)/100);
}

function baseScore(parcel:Parcel, weights:Record<ScoreKey,number>) {
  return tenth(scoreKeys.reduce((sum,key)=>sum+(key === "intelligence" ? 50 : parcel.factors[key])*weights[key],0)/100);
}

function stageLabel(stage:Stage) {
  return ({new:"Fresh",screening:"Reviewed",pipeline:"Keep",passed:"Passed"} as Record<Stage,string>)[stage];
}

function scoreChange(parcel:Parcel, weights:Record<ScoreKey,number>, logs:OutreachLog[]) {
  return tenth(score(parcel,weights,logs)-baseScore(parcel,weights));
}

export default function Home({enabled}:{enabled:boolean}) {
  const [inventory,setInventory]=useState<Parcel[]>([]);
  const [failed,fail]=useState(false);
  useEffect(()=>{
    fetch("/inventory.bin?v="+refreshStatus.lastChecked).then(async res=>{
      if(!res.ok||!res.body) throw Error();
      const data:Parcel[]=await new Response(res.body.pipeThrough(new DecompressionStream("gzip"))).json();
      if(data.length!==refreshStatus.totalSites) throw Error();
      setInventory(refine(data));
    }).catch(()=>fail(true));
  },[]);
  if(!inventory.length)return <main className="page"><h1>Matt’s Deal Screener</h1>{failed?<button onClick={()=>location.reload()}>Inventory unavailable · Retry</button>:<p>Loading {refreshStatus.totalSites.toLocaleString("en-US")} parcels…</p>}</main>;
  return <Workspace inventory={inventory} enabled={enabled}/>;
}

function Workspace({inventory,enabled}:{inventory:Parcel[],enabled:boolean}){
  const store=useBook();
  const [checks,setChecks]=useState<Checks>(()=>{try{return JSON.parse(localStorage.getItem(reviewKey)||"{}")}catch{return {}}});
  const parcels=useMemo(()=>inventory.map(p=>{
    const c=checks[p.id];
    return {...p,factors:{...p.factors,regulatory:rating(c),motivation:Math.min(100,p.factors.motivation+(c?.tax==="issue"?15:0))}};
  }),[inventory,checks]);
  const contactMatches=useMemo(()=>{
    const byCompany=new Map<string,Parcel[]>();
    const key=(p:Parcel)=>p.ownerType==="Business entity"&&p.mailing!=="Not supplied"&&p.owner?JSON.stringify([p.owner,p.mailing]):"";
    for(const p of inventory){
      const k=key(p),c=store.book[p.id];
      if(!k||!c||(!c.phone&&!c.email)||c.name.trim().toLowerCase()!==p.owner.toLowerCase())continue;
      byCompany.set(k,[...(byCompany.get(k)||[]),p]);
    }
    return (p:Parcel)=>byCompany.get(key(p))?.find(q=>q.id!==p.id);
  },[inventory,store.book]);
  const [offset,setOffset]=useState(0);
  const [signal,setSignal]=useState("");
  const [logQuery,setLogQuery]=useState("");
  const [county,setCounty]=useState("");
  const counties=useMemo(()=>Array.from(new Set(parcels.map(p=>p.county||""))).sort(),[parcels]);
  const size=50;
  const [weights,setWeights] = useState(initialWeights);
  const [tab,setTab] = useState("New Sites");
  const [picked,setSelected]=useState<Parcel>(parcels[0]);
  const selected=parcels.find(p=>p.id===picked.id)||picked;
  const [search,setSearch]=useState("");
  const [query,setQuery] = useState("");
  const [status,setStatus]=useState("Loading workflow…");
  const [logs,setLogs] = useState<OutreachLog[]>([]);
  const [workflows,setWorkflows] = useState<WorkflowMap>({});
  const [showLog,setShowLog] = useState(false);
  const [listFilter,filterList]=useState<Stage|"all">("pipeline");
  const [listQuery,setListQuery]=useState("");
  const [busy,setBusy]=useState(false);
  const [failure,setFailure]=useState("");
  const [geoState,setGeoState] = useState<"all"|"NJ"|"PA">("all");
  const [geoArea,setGeoArea] = useState("all");

  useEffect(()=>{
    fetch("/api/model").then(response=>response.ok?response.json():Promise.reject()).then(data=>{
      setStatus(data.preview?"Local preview":"Saved workflow");
      if (data.weights) setWeights(data.weights);
      if (data.logs) setLogs(data.logs.map((item:{id:number;contactDate:string;parcelId:string;method:string;response:string;motivation:string;nextAction:string;rating:number})=>({
        id:item.id,date:item.contactDate,parcel:item.parcelId,method:item.method,response:item.response,motivation:item.motivation,next:item.nextAction,rating:item.rating,
      })).reverse());
      if (data.workflows) setWorkflows(Object.fromEntries(data.workflows.map((item:Workflow)=>[item.parcelId,item])));
    }).catch(()=>setStatus("Workflow unavailable"));
  },[]);

  const stageFor = (parcelId:string):Stage => workflows[parcelId]?.stage || "new";
  const ranked = useMemo(()=>parcels.map(parcel=>({parcel,value:score(parcel,weights,logs)})).sort((a,b)=>b.value-a.value).map(row=>row.parcel),[weights,logs,parcels]);
  const activeSites = useMemo(()=>ranked.filter(parcel=>!parcel.retained&&!parcel.conflict&&rating(checks[parcel.id])!==5&&stageFor(parcel.id)==="new"),[ranked,workflows]);
  const geoAreas = useMemo(()=>{
    if (geoState==="NJ") return [...new Set(activeSites.filter(parcel=>parcel.state==="NJ").map(parcel=>parcel.county||"Unknown"))].sort();
    if (geoState==="PA") return [...new Set(activeSites.filter(parcel=>parcel.state==="PA").map(propertyTown))].sort();
    return [];
  },[geoState,activeSites]);
  const geographyPool = useMemo(()=>activeSites.filter(parcel=>{
    if (geoState==="all") return true;
    if (parcel.state!==geoState) return false;
    if (geoArea==="all") return true;
    return geoState==="NJ"?parcel.county===geoArea:propertyTown(parcel)===geoArea;
  }),[activeSites,geoState,geoArea]);
  const matches=useMemo(()=>search.trim()?(ranked.find(p=>p.id===search)?ranked.filter(p=>p.id===search):ranked.filter(p=>{
    const c=store.book[p.id];
    return [p.id,p.address,p.county,p.mailing,owner(p,store.book),c?.phone||p.phone,c?.email||p.email].join(" ").toLowerCase().includes(search.trim().toLowerCase());
  })):geographyPool,[ranked,search,store.book,geographyPool]);
  const screenFive = matches.slice(0,5);
  const pipeline = useMemo(()=>ranked.filter(parcel=>stageFor(parcel.id)==="pipeline"),[ranked,workflows]);
  const previouslyScreened = useMemo(()=>ranked.filter(parcel=>stageFor(parcel.id)==="screening"),[ranked,workflows]);
  const freshSites = useMemo(()=>ranked.filter(parcel=>stageFor(parcel.id)==="new"),[ranked,workflows]);
  const passedCount = useMemo(()=>ranked.filter(parcel=>stageFor(parcel.id)==="passed").length,[ranked,workflows]);
  const historyRows=useMemo(()=>ranked.filter(p=>{
    const stage=stageFor(p.id);
    if(stage==="new"||(listFilter!=="all"&&stage!==listFilter))return false;
    return [p.id,p.address,p.county,owner(p,store.book)].join(" ").toLowerCase().includes(listQuery.trim().toLowerCase());
  }),[ranked,workflows,listFilter,listQuery,store.book]);
  const newSites = useMemo(()=>freshSites.filter(parcel=>{
    if(county&&parcel.county!==county) return false;
    if(signal==="tenure"&&(!parcel.deedDate||Number(parcel.deedDate.slice(0,4))>currentYear-20))return false;
    if(signal==="tax"&&(!parcel.taxCode||parcel.taxCode==="0"))return false;
    if(signal==="owner"&&!owner(parcel,store.book))return false;
    if(signal==="direct"&&!(store.book[parcel.id]?.phone||store.book[parcel.id]?.email||parcel.phone||parcel.email||contactMatches(parcel)))return false;
    if(signal==="verified"&&rating(checks[parcel.id])!==100)return false;
    if(signal==="address"&&parcel.locationOnly)return false;
    if(!query.trim()) return true;
    const haystack=`${parcel.id} ${parcel.state} ${parcel.county} ${parcel.address} ${owner(parcel,store.book)||parcel.owner} ${parcel.zoning} ${parcel.flags.join(" ")}`.toLowerCase();
    return haystack.includes(query.trim().toLowerCase());
  }),[freshSites,query,store.book,county,signal,checks,contactMatches]);
  useEffect(()=>setOffset(0),[query,county,signal]);
  const start=Math.min(offset,Math.max(0,Math.floor((newSites.length-1)/size)*size));
  const totalWeight = Object.values(weights).reduce((sum,value)=>sum+value,0);

  useEffect(()=>{
    if (screenFive[0]) setSelected(screenFive.find(p=>p.id===search)||screenFive[0]);
  },[geoState,geoArea,search,status]);

  async function persist(method:"PATCH"|"POST",body:object){
    setBusy(true);
    setFailure("");
    try{
      const response=await fetch("/api/model",{method,headers:{"content-type":"application/json"},body:JSON.stringify(body)});
      if(!response.ok) throw Error();
      return true;
    }catch{
      setFailure("Could not save. Check your connection and retry.");
      return false;
    }finally{setBusy(false)}
  }
  const setParcelWorkflow = async (parcelId:string,stage:Stage,nextAction=workflows[parcelId]?.nextAction||"") => {
    if(busy||!await persist("PATCH",{type:"workflow",parcelId,stage,nextAction}))return false;
    if(tab==="Screen"&&!search&&stage!=="new"){
      const next=geographyPool.find(p=>p.id!==parcelId);
      if(next)setSelected(next);
    }
    const workflow={parcelId,stage,nextAction,updatedAt:new Date().toISOString()};
    setWorkflows(current=>({...current,[parcelId]:workflow}));
    if(stage!=="new"&&tab!=="Keep List"){filterList(stage);setListQuery("");}
    return true;
  };

  const saveWeights = (next:Record<ScoreKey,number>) => {
    setWeights(next);
    fetch("/api/model",{method:"PATCH",headers:{"content-type":"application/json"},body:JSON.stringify({type:"weights",weights:next})}).catch(()=>{});
  };

  const openParcel = (parcel:Parcel,nextTab="Screen") => {
    setSelected(parcel);
    setSearch(parcel.id);
    setTab(nextTab);
    requestAnimationFrame(()=>document.getElementById("site-detail")?.scrollIntoView());
  };

  const exportCsv = () => {
    const rows=[
      ["parcel_id","added_on","added_by","stage","state","county","address","owner","mailing_address","lot_sf","land_assessment","improvement_assessment","base_score","outreach_intelligence","current_score","next_action","source_url","deed_date","reported_price","book","page","tax_code","review_score"],
      ...ranked.map(parcel=>[parcel.id,parcel.addedOn||"",parcel.addedOn?"":parcel.addedBy||refreshStatus.lastChecked,stageFor(parcel.id),parcel.state,parcel.county,parcel.address,parcel.owner,parcel.mailing,parcel.lot,parcel.land,parcel.improvement,baseScore(parcel,weights),outreachIntelligence(parcel.id,logs),score(parcel,weights,logs),workflows[parcel.id]?.nextAction||"",parcel.sourceUrl,parcel.deedDate,parcel.salePrice,parcel.book,parcel.page,parcel.taxCode,parcel.factors.regulatory]),
    ];
    const csv=rows.map(row=>row.map(value=>`"${String(value??"").replace(/^[=+@-]/,match=>"'"+match).replaceAll('"','""')}"`).join(",")).join("\n");
    const link=document.createElement("a");
    link.href=URL.createObjectURL(new Blob([csv],{type:"text/csv"}));
    link.download="mat-disanto-deal-screener.csv";
    link.click();
    URL.revokeObjectURL(link.href);
  };

  const submitOutreach = async (event:FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form=new FormData(event.currentTarget);
    const parcelId=String(form.get("parcel"));
    const rating=Number(form.get("rating"));
    const disposition=String(form.get("disposition"));
    const stage:Stage=disposition==="auto"?(rating>=4?"pipeline":rating<=2?"passed":"screening"):disposition as Stage;
    const iso=String(form.get("date"));
    const log:OutreachLog={
      date:new Date(`${iso}T12:00:00`).toLocaleDateString("en-US",{month:"short",day:"numeric",year:"numeric"}),
      parcel:parcelId,method:String(form.get("method")),response:String(form.get("response")),motivation:String(form.get("motivation")),next:String(form.get("next")),rating,
    };
    const workflow={parcelId,stage,nextAction:log.next,updatedAt:new Date().toISOString()};
    if(busy||!await persist("POST",{contactDate:log.date,parcelId,method:log.method,response:log.response,motivation:log.motivation,nextAction:log.next,rating,stage}))return;
    filterList(stage);
    setListQuery("");
    setLogs(current=>[log,...current]);
    setWorkflows(current=>({...current,[parcelId]:workflow}));
    setShowLog(false);
    setTab("Keep List");
  };

  const selectedHistory=parcelLogs(selected.id,logs);
  const selectedChange=scoreChange(selected,weights,logs);

  const ready=status==="Local preview"||status==="Saved workflow";
  return <main>
    <header>
      <div className="brand"><span className="mark">MD</span><div><strong>Matt&apos;s Deal Screener</strong><small>NJ + Chester County PA</small></div></div>
      <nav>{["New Sites","Screen","Keep List","Outreach","Scoring"].map(item=><button className={tab===item?"active":""} disabled={!ready} onClick={()=>{if(item==="Screen"){setSearch("");if(geographyPool[0])setSelected(geographyPool[0]);}setTab(item)}} key={item}>{item}{item==="Screen"&&<b>{Math.min(5,geographyPool.length)}</b>}{item==="Keep List"&&pipeline.length>0&&<b>{pipeline.length}</b>}</button>)}</nav>
      <div className="headerRight"><span className="live">● {status}</span><span className="avatar">MD</span></div>
    </header>
    {failure&&<p role="alert" className="saveProblem">{failure}</p>}

    {tab==="Screen"&&<>
      <section className="hero compactHero"><div><p className="eyebrow">TOP UNREVIEWED SITES</p><h1>{search.trim()?"Property review":"The five best current choices."}</h1><p>Research leads ranked by score. Sites with known constraints or stale records are excluded. Confirm feasibility before pursuing a lot.</p></div></section>
      <section className="loopSteps"><div><b>1</b><span><strong>Screen five</strong><small>Highest public-record scores</small></span></div><i>→</i><div><b>2</b><span><strong>Select Keep</strong><small>Save the sites worth pursuing</small></span></div><i>→</i><div><b>3</b><span><strong>Reach ownership</strong><small>Log comments + 1–5 signal</small></span></div><i>→</i><div><b>4</b><span><strong>Re-rank Keep List</strong><small>Scores update from feedback</small></span></div></section>
      <section className="refreshPanel" aria-label="Daily property data refresh status"><div className="refreshSuccess"><i aria-hidden="true">✓</i><span><small>DAILY DATA REFRESH</small><strong>{refreshStatus.status==="success"?"Successful":"Needs attention"}</strong></span></div><dl><div><dt>Last checked</dt><dd>{displayDate(refreshStatus.lastChecked)}</dd></div><div><dt>New sites found</dt><dd>{refreshStatus.newSites}</dd></div><div><dt>Existing sites updated</dt><dd>{refreshStatus.updatedSites}</dd></div><div><dt>Refresh</dt><dd>{status==="Local preview"?"Local snapshot":"Daily · 6:17 AM ET"}</dd></div></dl></section>
      <section className="geoBar"><div><label>State<select aria-label="Filter top five by state" value={geoState} onChange={event=>{setSearch("");setGeoState(event.target.value as "all"|"NJ"|"PA");setGeoArea("all")}}><option value="all">All regions</option><option value="NJ">New Jersey</option><option value="PA">Pennsylvania</option></select></label><label className={geoState==="all"?"disabled":""}>{geoState==="NJ"?"County":geoState==="PA"?"Town":"County / town"}<select aria-label={geoState==="NJ"?"Filter by New Jersey county":"Filter by Chester County town"} value={geoArea} disabled={geoState==="all"} onChange={event=>{setSearch("");setGeoArea(event.target.value)}}><option value="all">{geoState==="NJ"?"All NJ counties":geoState==="PA"?"All Chester County towns":"Select a state first"}</option>{geoAreas.map(area=><option value={area} key={area}>{area}</option>)}</select></label></div><span>Ranking {geographyPool.length} eligible {geographyPool.length===1?"site":"sites"} by live KE score · {refreshStatus.totalSites} tracked total</span></section>
      <section className="sectionHead"><div><h2>{search.trim()?"Top search results":"Top five current choices"}</h2><p>{search.trim()?matches.length+" matches across all stages and regions":"Select a card for details. Use Move this site to record a decision."}</p></div>
        <input className="siteSearch" type="search" aria-label="Find any tracked site" placeholder="Search all sites, owners or contacts" value={search} onChange={e=>setSearch(e.target.value)}/>
      </section>
      <div className="workspace"><div className="cards">{screenFive.map((parcel,index)=><article key={parcel.id} className={`target ${selected.id===parcel.id?"selected":""}`} ><button className="pickSite" aria-label={`Show details for ${parcel.address}`} onClick={()=>{setSelected(parcel);if(window.innerWidth<=900) document.getElementById("site-detail")?.scrollIntoView()}}/><span className="rank">{index+1}</span><div className="targetMain"><div><span className="parcelId">{parcel.id}</span><span className={`status stage-${stageFor(parcel.id)}`}>{stageLabel(stageFor(parcel.id))}</span></div><h3><MapLink site={parcel}/></h3><small className="added">{added(parcel)}</small><p>{owner(parcel,store.book)||parcel.owner} · {store.book[parcel.id]?"Saved contact":parcel.ownerType}</p><p className="reason">{parcel.reason}</p><div className="chips">{parcel.flags.slice(0,3).map(flag=><span key={flag}>{flag}</span>)}</div></div><div className="score"><strong>{score(parcel,weights,logs)}</strong><span>KE SCORE</span>{scoreChange(parcel,weights,logs)!==0&&<em className={scoreChange(parcel,weights,logs)>0?"positive":"negative"}>{scoreChange(parcel,weights,logs)>0?"+":""}{scoreChange(parcel,weights,logs)} feedback</em>}</div></article>)}{screenFive.length===0&&<div className="empty"><strong>No matching sites.</strong><span>Try another search or location.</span></div>}</div>
        {(screenFive.length>0||rating(checks[selected.id])===5)&&<aside id="site-detail"><div className="asideTop"><div><span className="parcelId">PARCEL {selected.id}</span><h2><MapLink site={selected}/></h2><small className="added">{added(selected)}</small></div><button onClick={()=>setShowLog(true)}>Log feedback</button></div>
          <ContactCard key={selected.id} lot={selected} store={store} enabled={enabled}/>
          {selected.mailing && selected.mailing!=="Not supplied" && parcels.some(p=>p.id!==selected.id&&p.mailing===selected.mailing)&&<details className="related"><summary>Other lots at this mailing address · first 30</summary><small>Confirm ownership separately.</small>{ranked.filter(p=>p.id!==selected.id&&p.mailing===selected.mailing).slice(0,30).map(p=><button key={p.id} onClick={()=>openParcel(p)}>{p.address}</button>)}</details>}
          {contactMatches(selected)&&<section className="research"><b>Possible company contact</b><p>Same recorded business and mailing address as {contactMatches(selected)!.address}. Verify before use.</p>
           <button onClick={()=>openParcel(contactMatches(selected)!)}>Review saved contact</button></section>}
          <Research p={selected} key={"research"+selected.id} all={parcels} year={currentYear} check={checks[selected.id]} save={value=>{
            const next={...checks,[selected.id]:value};
            localStorage.setItem(reviewKey,JSON.stringify(next));setChecks(next);
          }}/>
          <div className="scoreSummary"><div className="scoreRing"><strong>{score(selected,weights,logs)}</strong><span>CURRENT<br/>KE SCORE</span></div><div><span>Initial screen</span><strong>{baseScore(selected,weights)}</strong><span>Owner feedback</span><strong className={selectedChange>0?"positive":selectedChange<0?"negative":""}>{selectedChange>0?"+":""}{selectedChange}</strong><small>{selectedHistory.length?`${selectedHistory.length} outreach ${selectedHistory.length===1?"entry":"entries"}`:"No owner feedback yet"}</small></div></div>
          <div className="breakdown">{scoreKeys.map(key=><div key={key}><span>{labels[key]} <em>{weights[key]}%</em></span><div><i style={{width:`${factorValue(selected,key,logs)}%`}}/></div><b>{factorValue(selected,key,logs)}</b></div>)}</div>
          <div className="angle"><span>SUGGESTED OUTREACH ANGLE</span><p>“{selected.angle}”</p></div>
          <div className="workflowControl"><label>Move this site<select disabled={busy} aria-label="Move selected site" value={stageFor(selected.id)} onChange={event=>setParcelWorkflow(selected.id,event.target.value as Stage,workflows[selected.id]?.nextAction)}><option value="new">Fresh / not screened</option><option value="screening">Reviewed</option><option value="pipeline">Keep list</option><option value="passed">Passed</option></select></label><small>Reviewed, kept and passed sites move to Keep List. Return a site to New to put it back in the top-five pool.</small></div>
          <dl><div><dt>Lot / building</dt><dd>{selected.lot?selected.lot.toLocaleString():"Not supplied"} / {selected.building?selected.building.toLocaleString():"Not supplied"} sf</dd></div><div><dt>Built / zoning</dt><dd>{selected.year||"Unknown"} · {selected.zoning}</dd></div><div><dt>Assessed value</dt><dd>{money(selected.land)} land · {money(selected.improvement)} improvements</dd></div><div><dt>Tax / approvals</dt><dd>{selected.delinquency} · {selected.approvals}</dd></div></dl>
          <div className="sourceBox"><span>PUBLIC RECORD SOURCE</span><a href={selected.sourceUrl} target="_blank" rel="noreferrer">{selected.sourceName} ↗</a><small>{selected.sourceDate} · checked {selected.sourceChecked}</small><p>{selected.sourceNote}</p></div>
        </aside>}</div>
    </>}

    {ready&&tab==="Keep List"&&<section className="page"><div className="pageTitle"><div><p className="eyebrow">DECISION HISTORY</p><h1>Keep List</h1><p>All your decisions, ranked by current score. Change a site to New to return it to New Sites. {status==="Local preview"&&"This local copy includes saved stages only. Changes here stay local."}</p></div><button onClick={exportCsv}>Export screening data</button></div>
      <section className="workbar inline"><input type="search" aria-label="Search keep list" placeholder="Address, owner or parcel" value={listQuery} onChange={e=>setListQuery(e.target.value)}/>
        <div className="segmented">{([["pipeline","Kept",pipeline.length],["screening","Reviewed",previouslyScreened.length],["passed","Passed",passedCount],["all","All",ranked.length-freshSites.length]] as const).map(([stage,label,count])=>
          <button key={stage} aria-pressed={stage===listFilter} className={stage===listFilter?"selected":""} onClick={()=>filterList(stage)}>{label} {count}</button>)}</div>
      </section>
      {historyRows.length===0?<div className="emptyState"><strong>No sites match this view.</strong><span>Select another category or check your search.</span><button onClick={()=>setTab("Screen")}>Review today’s five</button></div>:<div className="tableWrap"><table><thead><tr><th>Rank / property</th><th>Owner</th><th>Live score</th><th>Owner signal</th><th>Latest comments</th><th>Next action</th><th>List</th><th></th></tr></thead><tbody>{historyRows.map((parcel,index)=>{const history=parcelLogs(parcel.id,logs);const latest=history[0];return <tr key={parcel.id}><td><b>#{index+1} · <MapLink site={parcel}/></b><span>{added(parcel)}</span><span>{parcel.id} · {parcel.county}, {parcel.state}</span></td><td>{owner(parcel,store.book)||parcel.owner}<span>{store.book[parcel.id]?"Saved contact":parcel.ownerType}</span></td><td><strong className="tableScore">{score(parcel,weights,logs)}</strong><span>{scoreChange(parcel,weights,logs)>=0?"+":""}{scoreChange(parcel,weights,logs)} from feedback</span></td><td>{outreachIntelligence(parcel.id,logs)}/100<span>{history.length} logged contact{history.length===1?"":"s"}</span></td><td>{latest?.response||"No comments yet"}<span>{latest?.motivation}</span></td><td>{workflows[parcel.id]?.nextAction||latest?.next||"Define next action"}</td><td><select disabled={busy} className="workflowSelect" aria-label={`Move ${parcel.address}`} value={stageFor(parcel.id)} onChange={event=>setParcelWorkflow(parcel.id,event.target.value as Stage,workflows[parcel.id]?.nextAction)}><option value="new">New</option><option value="screening">Reviewed</option><option value="pipeline">Keep</option><option value="passed">Passed</option></select></td><td><button className="tableButton" onClick={()=>openParcel(parcel)}>Details</button> <button className="tableButton" onClick={()=>{setSelected(parcel);setShowLog(true)}}>Log feedback</button></td></tr>})}</tbody></table></div>}
    </section>}

    {!ready?<section className="page" role="status">{status} {status==="Workflow unavailable"&&<button onClick={()=>location.reload()}>Retry</button>}</section>:null}
    {ready&&tab==="New Sites"&&<section className="page"><div className="pageTitle"><div><p className="eyebrow">PROPERTY INVENTORY</p><h1>New Sites</h1><p>All unreviewed lots. Review opens the property and moves it to Reviewed in Keep List. Clicking an address only opens Maps.</p></div><button onClick={exportCsv}>Export screening data</button></div>
      <section className="workbar inline"><input aria-label="Search new sites" placeholder="Search parcel, owner, address or municipality…" value={query} onChange={event=>setQuery(event.target.value)}/><span>{freshSites.length.toLocaleString()} unreviewed · {status==="Local preview"?"Local snapshot · Deployment schedule daily at 6:17 AM ET":"Daily check at 6:17 AM ET"} · Last import {displayDate(refreshStatus.lastChecked)}</span></section>
      <div className="browse">
        <select aria-label="County" value={county} onChange={e=>setCounty(e.target.value)}><option value="">All counties</option>{counties.map(c=><option key={c}>{c}</option>)}</select>
        <select aria-label="Research filter" value={signal} onChange={e=>setSignal(e.target.value)}>
          <option value="">All records</option><option value="tenure">Deed year 20+ years ago</option><option value="tax">Tax code to investigate</option><option value="owner">Named owner</option><option value="address">Numbered street address</option><option value="direct">Phone or email lead</option><option value="verified">All site checks clear</option>
        </select>
        <span>{newSites.length?start+1:0}–{Math.min(start+size,newSites.length)} of {newSites.length.toLocaleString()}</span>
        <button disabled={!start} onClick={()=>setOffset(start-size)}>Previous</button><button disabled={start+size>=newSites.length} onClick={()=>setOffset(start+size)}>Next</button>
      </div>
      <div className="tableWrap"><table><thead><tr><th>Rank / property</th><th>Owner</th><th>Public-record signal</th><th>Move site</th><th>Initial score</th><th>Current score</th><th></th></tr></thead><tbody>{newSites.slice(start,start+size).map((parcel,index)=><tr key={parcel.id}><td><b>#{start+index+1} · <MapLink site={parcel}/></b><span>{added(parcel)}</span><span>{parcel.id} · {parcel.county}, {parcel.state}</span></td><td>{owner(parcel,store.book)||parcel.owner}<span>{store.book[parcel.id]?"Saved contact":parcel.ownerType}</span></td><td>{parcel.reason}<span>{parcel.locationOnly?"Approximate location · ":""}{parcel.taxCode?"Check tax code · ":""}{parcel.deedDate||"Deed date unavailable"} · {parcel.sourceName}</span></td><td><select disabled={busy} className="workflowSelect" aria-label={`Move ${parcel.address}`} value={stageFor(parcel.id)} onChange={event=>setParcelWorkflow(parcel.id,event.target.value as Stage,workflows[parcel.id]?.nextAction)}><option value="new">New</option><option value="screening">Reviewed</option><option value="pipeline">Keep</option><option value="passed">Passed</option></select></td><td>{baseScore(parcel,weights)}</td><td><strong className="tableScore">{score(parcel,weights,logs)}</strong><span>{parcelLogs(parcel.id,logs).length?`${outreachIntelligence(parcel.id,logs)}/100 outreach intelligence`:"No owner feedback"}</span></td><td><button className="tableButton" disabled={busy} onClick={async()=>{if(await setParcelWorkflow(parcel.id,"screening")){setListQuery("");openParcel(parcel);}}}>Review</button></td></tr>)}</tbody></table></div>
    </section>}

    {tab==="Outreach"&&<section className="page"><div className="pageTitle"><div><p className="eyebrow">YOUR FIELD INTELLIGENCE</p><h1>Outreach log</h1><p>Written comments and outcome ratings are the recursive input to the score.</p></div><button onClick={()=>setShowLog(true)}>+ Log outreach</button></div>
      <div className="callout"><strong>{logs.length?`${logs.length} owner contact ${logs.length===1?"entry":"entries"}`:"No outreach logged yet"}</strong><span>Each parcel’s 1–5 ratings are averaged and mapped transparently to an outreach-intelligence score of 10, 30, 50, 75 or 95.</span></div>
      <div className="tableWrap"><table><thead><tr><th>Contact date</th><th>Property</th><th>Method</th><th>Your comments</th><th>Owner motivation</th><th>Next action</th><th>Signal</th><th>Score impact</th></tr></thead><tbody>{logs.map((log,index)=>{const parcel=parcels.find(item=>item.id===log.parcel);return <tr key={log.id||`${log.parcel}-${index}`}><td>{log.date}</td><td><b>{parcel?<MapLink site={parcel}/>:log.parcel}</b><span>{log.parcel}</span></td><td>{log.method}</td><td>{log.response}</td><td>{log.motivation}</td><td>{log.next}</td><td><span className={`rating rating-${log.rating}`}>{log.rating}/5</span></td><td>{parcel&&<><b className={scoreChange(parcel,weights,logs)>0?"positive":scoreChange(parcel,weights,logs)<0?"negative":""}>{scoreChange(parcel,weights,logs)>0?"+":""}{scoreChange(parcel,weights,logs)}</b><span>current cumulative impact</span></>}</td></tr>})}</tbody></table></div>
    </section>}

    {tab==="Scoring"&&<section className="page scoringPage"><div className="pageTitle"><div><p className="eyebrow">TRANSPARENT RECURSIVE MODEL</p><h1>Scoring logic</h1><p>Public-record evidence starts the score. Your owner feedback changes it.</p></div><button onClick={()=>saveWeights(initialWeights)}>Reset defaults</button></div>
      <div className="weightGrid"><div className="weightPanel"><h2>Knowledge Equity Score</h2><p>Weighted sum of five 0–100 factors. Keep the total at 100%.</p>{scoreKeys.map(key=><label key={key}><span>{labels[key]}<small>{factorHelp[key]}</small></span><input aria-label={`${labels[key]} weight`} type="range" min="0" max="50" value={weights[key]} onChange={event=>saveWeights({...weights,[key]:Number(event.target.value)})}/><b>{weights[key]}%</b></label>)}<div className={`total ${totalWeight===100?"valid":"invalid"}`}><span>Total model weight</span><strong>{totalWeight}%</strong><small>{totalWeight===100?"✓ Ready to rank":"Adjust to exactly 100%"}</small></div></div>
        <div><div className="learning"><span>OUTREACH RECURSION</span><h2>How your rating updates a property</h2><div className="ratingMap">{Object.entries(ratingToIntelligence).map(([rating,value])=><span key={rating}><b>{rating}/5</b><i>→</i><strong>{value}</strong><small>intelligence</small></span>)}</div><p>Multiple contacts are averaged for that parcel. The result replaces the neutral 50 outreach factor; every ranking then recalculates with your current outreach-intelligence weight.</p></div><div className="formula"><span>LIVE FORMULA · {selected.address}</span><code>{scoreKeys.map(key=>`${factorValue(selected,key,logs)} × ${weights[key]}%`).join("  +  ")}</code><strong>= {score(selected,weights,logs)}</strong><small>Initial {baseScore(selected,weights)} · owner feedback {selectedChange>=0?"+":""}{selectedChange} · {selectedHistory.length} logged contact{selectedHistory.length===1?"":"s"}</small></div></div></div>
    </section>}

    {showLog&&<div className="modalBack" onClick={()=>setShowLog(false)}><form className="modal" onClick={event=>event.stopPropagation()} onSubmit={submitOutreach}><button type="button" className="close" onClick={()=>setShowLog(false)}>×</button><p className="eyebrow">OWNER FEEDBACK</p><h2>Log outreach</h2><p>Your comments, rating and disposition update this property immediately.</p><div className="formGrid">
      <label className="wide">Find property<input type="search" value={logQuery} onChange={e=>setLogQuery(e.target.value)} placeholder="Address or parcel ID"/></label><label className="wide">Property<select name="parcel" defaultValue={selected.id} required>{[selected,...parcels.filter(p=>p.id!==selected.id&&(p.id+" "+p.address).toLowerCase().includes(logQuery.toLowerCase())).slice(0,50)].map(parcel=><option key={parcel.id} value={parcel.id}>{parcel.address} · {owner(parcel,store.book)||parcel.owner}</option>)}</select></label>
      <label>Contact date<input name="date" type="date" defaultValue={new Date(Date.now()-new Date().getTimezoneOffset()*60000).toISOString().slice(0,10)} required/></label><label>Method<select name="method" defaultValue="Phone"><option>Phone</option><option>Email</option><option>Letter</option><option>In person</option></select></label>
      <label className="wide">Conversation notes<textarea name="response" placeholder="What did the owner say? What changed your view?" required/></label><label className="wide">Owner motivation / constraints<textarea name="motivation" placeholder="Timing, price expectations, partnership issues, tax concerns, retirement, no interest…" required/></label>
      <label>Next action<input name="next" placeholder="Call again, send option terms, research zoning…" required/></label><label>Owner signal<select name="rating" defaultValue="3"><option value="1">1 — Strong no / bad fit</option><option value="2">2 — Unfavorable</option><option value="3">3 — Neutral / unknown</option><option value="4">4 — Favorable</option><option value="5">5 — Strong interest</option></select></label>
      <label className="wide">Disposition<select name="disposition" defaultValue="auto"><option value="auto">Automatic: 4–5 Keep · 1–2 Pass · 3 Reviewed</option><option value="screening">Reviewed</option><option value="pipeline">Move to Keep List</option><option value="passed">Pass / archive</option></select><small className="fieldHint">Override Automatic when feedback is negative but you still want the adjusted site competing in future screens.</small></label>
    </div><div className="modalActions"><button type="button" onClick={()=>setShowLog(false)}>Cancel</button><button type="submit" disabled={busy}>Save and update score</button>{failure&&<p role="alert">{failure}</p>}</div></form></div>}
  </main>;
}
