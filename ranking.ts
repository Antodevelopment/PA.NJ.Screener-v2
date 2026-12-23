type Site = {
  county?:string; state?:string; land:number; improvement:number; lot:number;
  factors:{underutilization:number; fit:number};
};
export function refine<T extends Site>(sites:T[]):T[]{
  const groups=new Map<string,T[]>();
  const key=(p:T)=>p.state+"|"+p.county;
  for(const p of sites){
    if(!groups.has(key(p))) groups.set(key(p),[]);
    groups.get(key(p))!.push(p);
  }
  const ranks=new Map<T,number>();
  function percentile(group:T[],measure:(p:T)=>number){
    const sorted=group.filter(p=>measure(p)>0).sort((a,b)=>measure(a)-measure(b));
    for(let i=0;i<sorted.length;){
      let j=i+1;
      while(j<sorted.length && measure(sorted[j])===measure(sorted[i])) j++;
      const rank=sorted.length===1?50:100*(i+j-1)/2/(sorted.length-1);
      for(let k=i;k<j;k++) ranks.set(sorted[k],rank);
      i=j;
    }
  }
  const total=(p:T)=>p.land+p.improvement;
  for(const group of groups.values()) percentile(group,total);
  const costs=new Map(ranks);
  ranks.clear();
  for(const group of groups.values()) percentile(group,p=>p.lot);
  return sites.map(p=>{
    const size=ranks.get(p)??50;
    const affordability=100-(costs.get(p)??50);
    const share=total(p)>0?100*p.land/total(p):50;
    return {...p,factors:{...p.factors,
      underutilization:Math.round(0.6*share+0.4*size),
      fit:Math.round(affordability)
    }};
  });
}
export const tenth=(n:number)=>Math.round(n*10)/10;
