// Temporary local maintenance route; removed after the browser acknowledges it.
import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
async function allowed(request) {
  if (process.env.NODE_ENV !== "development") return false;
  const url = new URL(request.url);
  if (!["localhost", "127.0.0.1"].includes(url.hostname)) return false;
  try {
    const control = JSON.parse(await readFile(resolve(".tmp/browser-cache-reset-control.json"), "utf8"));
    return Date.now() < control.expires && url.searchParams.get("token") === control.token;
  } catch { return false; }
}
export async function GET(request) {
  if (!(await allowed(request))) return new Response(null, { status: 404 });
  return new Response(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Refreshing OpenLearn</title><body style="font:16px system-ui;max-width:540px;margin:15vh auto;padding:24px;color:#192c54"><h1>Refreshing OpenLearn</h1><p id="status">Clearing this app’s cached assets…</p><script>
  (async()=>{
    try {
      const names = 'caches' in window ? await caches.keys() : [];
      const ours = names.filter(name => /^(openlearn|househunting)[-:]/i.test(name));
      await Promise.all(ours.map(name => caches.delete(name)));
      let workerUpdated = false;
      if ('serviceWorker' in navigator) {
        const registrations = await navigator.serviceWorker.getRegistrations();
        for (const registration of registrations) {
          const worker = registration.active || registration.waiting || registration.installing;
          if (!worker || new URL(worker.scriptURL).pathname !== '/sw.js') continue;
          const updated = await navigator.serviceWorker.register('/sw.js?development=true', {scope:'/'});
          updated.waiting?.postMessage({type:'SKIP_WAITING'});
          workerUpdated = true;
        }
      }
      const response = await fetch(location.href, {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({cleared:ours.length,workerUpdated})});
      if (!response.ok) throw new Error('The reset could not be confirmed.');
      document.getElementById('status').textContent = 'Cache refreshed. Opening OpenLearn…';
      setTimeout(()=>location.replace('/'),500);
    } catch(error) { document.getElementById('status').textContent = error.message; }
  })();
  </script></body></html>`, {headers:{"Content-Type":"text/html; charset=utf-8","Cache-Control":"no-store","Clear-Site-Data":'"cache"',"Referrer-Policy":"no-referrer"}});
}
export async function POST(request) {
  if (!(await allowed(request)) || request.headers.get("origin") !== new URL(request.url).origin)
    return new Response(null, {status:403});
  const data = await request.json();
  await writeFile(resolve(".tmp/browser-cache-reset-receipt.json"), JSON.stringify({completed:true,cleared:Number(data.cleared)||0,workerUpdated:data.workerUpdated===true,completedAt:new Date().toISOString()}));
  return Response.json({ok:true}, {headers:{"Cache-Control":"no-store"}});
}
