import {readFileSync} from "node:fs";
import {gunzipSync} from "node:zlib";
import {join} from "node:path";

type Address={id:string;address:string;locationOnly?:boolean;retained?:boolean;conflict?:boolean};
let index:Map<string,Address>|undefined;
function addresses(){
  if(!index){
    const rows:Address[]=JSON.parse(gunzipSync(readFileSync(join(process.cwd(),"public","inventory.bin"))).toString());
    index=new Map(rows.map(({id,address,locationOnly,retained,conflict})=>[id,{id,address,locationOnly,retained,conflict}]));
  }
  return index;
}

function reply(data:object,status=200){
  return Response.json(data,{status,headers:{"Cache-Control":"private, no-store"}});
}

export async function POST(request:Request){
  const key=process.env.REALESTATE_API_KEY;
  const secret=process.env.OWNER_LOOKUP_SECRET;
  if(!key || !secret || secret.length<24)
    return reply({error:"Paid lookup is disabled. Configure both server secrets or use the record links below."},503);
  if(request.headers.get("authorization")!=="Bearer "+secret)
    return reply({error:"Check your lookup passphrase."},403);
  const input=await request.json().catch(()=>null);
  const parcel=addresses().get(input?.id);
  if(!parcel) return reply({error:"Unknown parcel."},400);
  const [address,city,state,zip]=parcel.address.split(/,\s*/);
  if(!address || !city || !state || parcel.locationOnly || parcel.retained || parcel.conflict || !/^(NJ|PA)$/i.test(state) || (zip&&!/^\d{5}$/.test(zip)) || parcel.address.split(",").length>4)
    return reply({error:"Check this address manually."},400);

  async function lookup(method:string,body:object){
    const res=await fetch("https://api.realestateapi.com/v2/"+method,{
      method:"POST",cache:"no-store",signal:AbortSignal.timeout(10000),
      headers:{"x-api-key":key!,"content-type":"application/json"},
      body:JSON.stringify(body)
    });
    if(res.status===404) return null;
    if(!res.ok) throw Error();
    const json=await res.json();
    return json?.data ?? json;
  }

  try{
    const detail=await lookup("PropertyDetail",{address:address+", "+city+", "+state+(zip?" "+zip:""),exact_match:true});
    const info=detail?.ownerInfo;
    if(!info?.owner1FullName || info.owner1FullName.match(/redact|withheld|unknown|suppressed/i))
      return reply({error:"No exact owner match available. Check the county record."},404);
    const result={name:String(info.owner1FullName),phone:"",email:"",note:"Primary owner only. Verify the parcel and current deed."};
    if(input.contacts===true && info.owner1Type==="Individual" && info.owner1FirstName && info.owner1LastName){
      try{
        const first=info.owner1FirstName,last=info.owner1LastName;
        const trace=await lookup("SkipTrace",{address,city,state:state.toUpperCase(),zip,first_name:first,last_name:last});
        const norm=(s:unknown)=>String(s??"").trim().toLowerCase();
        const matches=(trace?.persons??[]).filter((p:Record<string,unknown>)=>
          norm(p.firstName??p.first_name)===norm(first) && norm(p.lastName??p.last_name)===norm(last));
        result.note="No unique matching contact. Verify ownership before outreach.";
        if(matches.length===1){
          const person=matches[0];
          const phone=person.phones?.find((p:Record<string,unknown>)=>
            (p.dnc??p.doNotCall??p.isDnc)===false && /^\+?[\d ().-]{10,20}$/.test(String(p.phone??p.number??p.phoneNumber)));
          result.phone=String(phone?.phone??phone?.number??phone?.phoneNumber??"");
          result.email=person.emails?.find((e:unknown)=>typeof e==="string" && /^[\w.+-]+@[\w.-]+\.\w+$/.test(e))??"";
          if(result.phone||result.email) result.note="Possible name match. Confirm identity and outreach permissions independently.";
        }
      }catch{result.note="Contact lookup failed. Owner lookup succeeded."}
    }
    return reply(result);
  }catch{return reply({error:"Provider unavailable. Check credentials and quota before retrying."},502)}
}
