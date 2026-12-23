import Home from "./screener";

export const dynamic = "force-dynamic";

export default function Page(){
  const enabled=!!process.env.REALESTATE_API_KEY && (process.env.OWNER_LOOKUP_SECRET?.length??0)>=24;
  return <Home enabled={enabled}/>;
}
