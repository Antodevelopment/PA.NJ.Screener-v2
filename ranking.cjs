const {refine,tenth}=require("../app/ranking.ts");
const assert=require("node:assert/strict");
const sites=JSON.parse(require("node:zlib").gunzipSync(require("node:fs").readFileSync("public/inventory.bin")));
const score=({factors:f})=>tenth((30*f.underutilization+25*f.regulatory+20*f.motivation+15*f.fit+10*f.intelligence)/100);
const updated=refine(sites);
for(const list of [sites,updated]){
  const values=list.map(score);
  console.log("Rounded to 74",values.filter(v=>Math.round(v)===74).length,"distinct scores",new Set(values).size,"range",Math.min(...values),Math.max(...values));
}
const sample={...sites[0],land:100,improvement:0,lot:200};
const [a,b,c,d]=refine([sample,{...sample},{...sample,land:200,lot:100},{...sample,county:"Other",lot:0}]);
assert.equal(score(a),score(b));
assert.ok(score(a)>score(c));
assert.equal(d.factors.fit,50);
assert.equal(d.factors.underutilization,80);
assert.ok(updated.every(p=>score(p)>=0&&score(p)<=100));
assert.ok(new Set(updated.map(score)).size>100);
