const fs=require("node:fs");
const assert=require("node:assert/strict");
const data=JSON.parse(require("node:zlib").gunzipSync(fs.readFileSync("public/inventory.bin")));
const ids=new Map(data.map(p=>[p.id,p]));
assert.equal(ids.size,data.length);
assert.equal(data.length,require("../app/data/refresh-status.json").totalSites);
assert.equal(new Set(data.filter(p=>p.state==="NJ").map(p=>p.county)).size,21);
for(const p of require("../app/data/real-parcels.json")){
  const row=ids.get(p.id);
  assert.ok(row);
  assert.equal(row.addedBy,p.addedBy);
}
for(const p of data){
  assert.ok(p.address&&p.county&&p.id);
  assert.ok(!!p.addedOn!==!!p.addedBy);
  if(p.state==="NJ")assert.ok(require("../app/recorders.json")[p.id.slice(0,2)]);
}
if(fs.existsSync('.env.preview-stages.json')){
  for(const w of require('../.env.preview-stages.json'))assert.ok(ids.has(w.parcelId));
}
console.log("Verified",ids.size,"IDs, recorder coverage and all historic parcels");
