const ts=require("typescript"),fs=require("node:fs"),assert=require("node:assert/strict");
const path=require.resolve("../app/api/owner/route.ts");
const route={};
new Function("exports","require",ts.transpileModule(fs.readFileSync(path,"utf8"),{
  compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}
}).outputText)(route,require("node:module").createRequire(path));
const secret="mock-password-for-testing-only";
const call=(id="0102-00040-00001",pass=secret)=>route.POST(new Request("http://localhost/api/owner",{
  method:"POST",headers:{authorization:"Bearer "+pass},body:JSON.stringify({id,contacts:true})
}));
let calls=0;
const person={firstName:"Test",lastName:"Person",phones:[{phone:"5555550100",dnc:true},{phone:"5555550101",dnc:false}],emails:["test@example.com"]};
let persons=[person];
global.fetch=async(url,opts)=>{
  calls++;
  if(url.endsWith("/PropertyDetail")){
    assert.equal(JSON.parse(opts.body).exact_match,true);
    return Response.json({data:{ownerInfo:{owner1FullName:"Test Person",owner1FirstName:"Test",owner1LastName:"Person",owner1Type:"Individual"}}});
  }
  return Response.json({persons});
};
(async()=>{
  delete process.env.REALESTATE_API_KEY;
  assert.equal((await call()).status,503);
  process.env.REALESTATE_API_KEY="test";
  process.env.OWNER_LOOKUP_SECRET=secret;
  assert.equal((await call(undefined,"bad")).status,403);
  assert.equal((await call("bad")).status,400);
  assert.equal(calls,0);
  const match=await (await call()).json();
  assert.equal(match.phone,"5555550101");
  assert.equal(match.email,"test@example.com");
  persons.push(person);
  assert.equal((await (await call()).json()).phone,"");
  global.fetch=async()=>Response.json({}, {status:404});
  assert.equal((await call()).status,404);
  console.log("Owner route checks passed");
})();
