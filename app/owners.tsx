import offices from "./recorders.json";
import {useEffect,useState, type FormEvent} from "react";

type Lot={id:string,address:string,owner:string,phone?:string,email?:string,mailing:string,state?:string,county?:string,sourceUrl?:string,sourceChecked?:string};
type Contact={name:string,phone:string,email:string,source:string,date:string};
type Book=Record<string,Contact>;
const storageKey="deal-contacts-v1";
export function useBook(){
  const [book,setBook]=useState<Book>({});
  const [problem,setProblem]=useState("");
  useEffect(()=>{
    try{setBook(JSON.parse(localStorage.getItem(storageKey)||"{}"))}
    catch{setProblem("Browser storage unavailable. Check site permissions.")}
  },[]);
  function save(id:string,value?:Contact){
    try{
      const next=JSON.parse(localStorage.getItem(storageKey)||"{}");
      if(value) next[id]=value;
      else delete next[id];
      localStorage.setItem(storageKey,JSON.stringify(next));
      setBook(next);
      setProblem("");
    }catch{setProblem("Could not save. Check browser storage.")}
  }
  return {book,save,problem};
}
export function owner(lot:Lot,book:Book){
  return book[lot.id]?.name || (/redacted|not supplied/i.test(lot.owner)?"":lot.owner);
}
function mail(lot:Lot){
  return lot.mailing==="Not supplied"?"":lot.mailing.trim();
}
function reference(lot:Lot){
  if(lot.state!=="NJ") return "Parcel "+lot.id;
  const [town,block,number,unit]=lot.id.split("-");
  const format=(s:string)=>s.replace(/^0+(?=\d)/,"").replace(/\s+/g,".");
  return "District "+town+" · Block "+format(block)+" · Lot "+format(number)+(unit?" · "+unit:"");
}
function Copy({value,label}:{value:string,label:string}){
  const [status,set]=useState("");
  return <button onClick={async()=>{
    try{await navigator.clipboard.writeText(value);set("Copied")}
    catch{set("Select text to copy")}
    setTimeout(()=>set(""),2000);
  }}>{status||label}</button>;
}
type Props={lot:Lot,store:ReturnType<typeof useBook>,enabled:boolean};
export function ContactCard({lot,store,enabled}:Props){
  const entry=store.book[lot.id];
  const name=owner(lot,store.book);
  const phone=entry?.phone||lot.phone;
  const email=entry?.email||lot.email;
  const [message,setMessage]=useState("");
  const [busy,setBusy]=useState(false);
  const [candidate,setCandidate]=useState<Contact>();
  const [editing,setEditing]=useState(false);
  const draft=candidate||entry||{name,phone,email,source:''};
  async function lookup(e:FormEvent<HTMLFormElement>){
    e.preventDefault();
    const data=new FormData(e.currentTarget);
    setBusy(true);
    setMessage("");
    try{
      const res=await fetch("/api/owner",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+data.get("secret")},
        body:JSON.stringify({id:lot.id,contacts:data.has("contacts")})});
      const value=await res.json();
      if(!res.ok){setMessage(value.error);return}
      setCandidate({name:value.name,phone:value.phone,email:value.email,source:"RealEstateAPI",date:""});
      setMessage(value.note);
      setEditing(true);
    }catch{setMessage("Lookup failed. Check your connection.")}
    finally{setBusy(false)}
  }
  return <section className="contact">
    <div className="eyebrow">OWNER & CONTACT</div>
    <h3>{name||"Owner needs research"}</h3>
    <small>{entry?entry.source+" · saved "+entry.date:name?"Assessment record · "+lot.sourceChecked:"Name redacted in NJ export"}</small>
    <p>{reference(lot)}</p>
    <small>Tax mailing address</small>
    <p>{mail(lot)||"Unavailable"}</p>
    <div className="contactActions">
      {!phone&&!email&&<small>No direct phone or email on file.</small>}
    </div>
    <div className="contactActions">
      {mail(lot)&&<Copy label="Copy mailing label" value={(name||"Property Owner")+"\n"+mail(lot)}/>}
      <Copy label="Copy parcel" value={lot.address+" · "+reference(lot)}/>
      {phone&&<a href={"tel:"+phone.replace(/[^+\d]/g,"")}>{phone}</a>}
      {email&&<a href={"mailto:"+encodeURIComponent(email).replace("%40","@")}>{email}</a>}
    </div>
    <div className="contactActions">
      <a target="_blank" rel="noreferrer" href={lot.state==="NJ"?"https://nj.gov/transparency/property/":lot.sourceUrl}>Parcel records ↗</a>
      <a target="_blank" rel="noreferrer" href={lot.state==="PA"?"https://www.chesco.org/431/Records-Search":(offices as Record<string,string>)[lot.id.slice(0,2)]}>County recorder ↗</a>
      <a target="_blank" rel="noreferrer" href={lot.state==="PA"?"https://file.dos.pa.gov/search/business":"https://www.njportal.com/DOR/businessrecords/Default.aspx"}>Business registry ↗</a>
      <a target="_blank" rel="noreferrer" href={"https://www.google.com/search?q="+encodeURIComponent(name?'"'+name+'" '+lot.state+" business contact":lot.address+" property owner "+reference(lot))}>{name?"Search contacts":"Search owner"} ↗</a>
    </div>
    {enabled&&<details><summary>Paid owner lookup</summary>
      <form onSubmit={lookup}>
        <input type="password" name="secret" aria-label="Lookup passphrase" placeholder="Lookup passphrase" required autoComplete="off"/>
        <label><input type="checkbox" name="contacts"/> Also check individual contacts</label>
        <small>Sends this lot address to RealEstateAPI. Up to two billable requests.</small>
        <button disabled={busy}>{busy?"Searching…":"Look up owner"}</button>
      </form>
    </details>}
    <p role="status">{message}</p>
    {editing?<form key={JSON.stringify(draft)} onSubmit={e=>{
      e.preventDefault();
      const data=new FormData(e.currentTarget);
      const get=(key:string)=>String(data.get(key)||"").trim();
      if(!get("name")||!get("source")){setMessage("Enter a name and source.");return}
      store.save(lot.id,{name:get("name"),phone:get("phone"),email:get("email"),source:get("source"),date:new Date().toLocaleDateString()});
      setCandidate(undefined);setEditing(false);setMessage("");
    }}>
      <label>Owner<input required name="name" defaultValue={draft?.name??name}/></label>
      <label>Phone<input type="tel" name="phone" pattern="[0-9+ ().\-]{7,24}" defaultValue={draft?.phone}/></label>
      <label>Email<input type="email" name="email" defaultValue={draft?.email}/></label>
      <label>Source<input required name="source" placeholder="Deed, business website…" defaultValue={draft?.source}/></label>
      <small>Check details before saving. Saved on this browser only, accessible to anyone using this profile.</small>
      <div className="contactActions"><button>Save contact</button><button type="button" onClick={()=>{setCandidate(undefined);setEditing(false);setMessage("")}}>Cancel</button>
      {entry&&<button type="button" onClick={()=>{if(confirm("Remove this browser’s saved contact?")){store.save(lot.id);setEditing(false);setCandidate(undefined)}}}>Remove</button>}</div>
    </form>:<button onClick={()=>setEditing(true)}>{entry?"Edit contact":"Add contact"}</button>}
    {store.problem&&<p role="alert">{store.problem}</p>}
  </section>
}

