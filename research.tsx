import {useState,type FormEvent} from "react";
export type Evidence={
  id:string; state?:string; county?:string; municipality?:string; address:string;
  flags:string[]; lot:number; deedDate?:string; salePrice?:number; book?:string; page?:string;
  taxCode?:string; retained?:boolean; conflict?:boolean; locationOnly?:boolean;
};
export type Check={zoning:string;environment:string;access:string;tax:string;source:string;date:string};
export type Checks=Record<string,Check>;
export const reviewKey="deal-research-v1";
export function rating(check?:Check){
  if(!check) return 40;
  const fields=[check.zoning,check.environment,check.access];
  return fields.includes("issue")?5:40+fields.filter(v=>v==="clear").length*20;
}
const amount=(n?:number)=>n&&n>0?"$"+n.toLocaleString("en-US"):"Unavailable";
const web=(q:string)=>"https://www.google.com/search?q="+encodeURIComponent(q);
export function Research({p,all,check,save,year}:{p:Evidence;all:Evidence[];check?:Check;save:(value:Check)=>void;year:number}){
  const [error,setError]=useState("");
  const town=p.municipality||p.address.split(",")[1];
  const area=town+" "+p.county+" County "+p.state;
  const other=all.filter(q=>q.id!==p.id&&q.county===p.county&&q.municipality===town&&!q.retained&&!q.conflict&&
    q.flags[1]===p.flags[1]&&q.salePrice&&q.salePrice>=1000&&Number(q.deedDate?.slice(0,4))>=year-2&&
    p.lot>0&&q.lot>=p.lot/2&&q.lot<=2*p.lot).sort((a,b)=>b.deedDate!.localeCompare(a.deedDate!));
  function submit(e:FormEvent<HTMLFormElement>){
    e.preventDefault();
    const form=new FormData(e.currentTarget);
    const read=(k:string)=>String(form.get(k)||"").trim();
    if(!read("source")){setError("Record the source checked.");return}
    try{
      save({zoning:read("zoning"),environment:read("environment"),access:read("access"),tax:read("tax"),source:read("source"),date:new Date().toLocaleDateString("en-US")});
      setError("");
    }catch{setError("Browser storage unavailable. Review was not saved.")}
  }
  return <section className="research">
    <div className="eyebrow">DEED & SITE RESEARCH</div>
    {(p.retained||p.conflict||p.locationOnly)&&<p role="alert">{p.retained?"Historical record outside current results. ":""}{p.conflict?"Source records disagree. ":""}{p.locationOnly?"Approximate street location. ":""}Verify by parcel ID.</p>}
    <p>{p.state==="PA"?"Deed recorded":"Deed date"} <b>{p.deedDate||"Unavailable"}</b> · Sale <b>{amount(p.salePrice)}</b>{p.salePrice&&p.salePrice<1000?" · Possible nominal transfer":""}</p>
    {(p.book||p.page)&&<p>Book {p.book||"—"} · Page {p.page||"—"}</p>}
    <p>{p.taxCode?"Tax code "+p.taxCode+" · confirm with collector":"Tax balance unverified"} · {p.deedDate&&year-Number(p.deedDate.slice(0,4))>=20?"Deed year 20+ years ago. Confirm current ownership.":"Seller interest unknown."}</p>
    <details><summary>Similar recorded sales ({other.length})</summary>
      <p>Same municipality and use category, half to twice the lot area, from {year-2} onward in this inventory. Showing reported prices of $1,000 or more. Transfers may not be at market value. Confirm each deed before comparison.</p>
      {other.slice(0,5).map(q=><p key={q.id}>{q.address} · {q.id}<br/>{q.deedDate} · {amount(q.salePrice)} · {q.lot.toLocaleString()} sf</p>)}
      {other.length>5&&<small>Showing five latest records</small>}
    </details>
    <div className="contactActions">
      <a target="_blank" rel="noreferrer" href={web(area+" official zoning map ordinance")}>Find zoning ↗</a>
      <a target="_blank" rel="noreferrer" href={web(area+" planning board agendas "+p.address.split(",")[0])}>Planning agendas ↗</a>
      <a target="_blank" rel="noreferrer" href={p.state==="PA"?"https://www.chesco.org/162/Tax-Claim-Bureau":web(area+" tax collector tax sale notice")}>Tax sales ↗</a>
      <a target="_blank" rel="noreferrer" href="https://msc.fema.gov/portal/search">FEMA flood maps ↗</a>
      <a target="_blank" rel="noreferrer" href={p.state==="NJ"?"https://dep.nj.gov/srp/gis/interactive-mapping/":"https://www.depgis.state.pa.us/emappa/"}>Environmental maps ↗</a>
    </div>
    <details><summary>Feasibility review · {rating(check)}/100</summary>
      <form onSubmit={submit}>
        {([["zoning","Permitted use"],["environment","Flood & environmental"],["access","Access & utilities"],["tax","Tax balance"]] as const).map(([key,label])=>
          <label key={key}>{label}<select name={key} defaultValue={check?.[key]||"unknown"}>
            <option value="unknown">Unverified</option><option value="clear">Checked · clear</option><option value="issue">{key==="tax"?"Confirmed arrears":"Constraint"}</option>
          </select></label>)}
        <label>Source and findings<textarea name="source" required defaultValue={check?.source}/></label>
        <button>Save review in this browser</button>
        <small role="status">{error||(check?"Saved "+check.date:"Verify with the relevant agency before marking clear.")}</small>
      </form>
    </details>
  </section>
}
