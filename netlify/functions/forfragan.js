// Publikt: tar emot offertformuläret, kontrollerar uppgifterna på servern och skickar
// sedan vidare till Netlify Forms (som mejlar och skickar till appen som förut).
// Formuläret postades tidigare direkt till Netlify Forms, där kraven bara kontrolleras i
// webbläsaren – robotar kunde då skicka helt tomma förfrågningar.
import { json } from "../lib/bokning.js";

const FALT = ["typ", "event", "datum", "antal", "namn", "epost", "telefon", "meddelande", "bokning"];
const MAX = { meddelande: 4000, typ: 100, event: 200, bokning: 200 };
const EVENT = "Anmälan till event";

function kontrollera(d) {
  const v = {};
  for (const k of FALT) v[k] = String(d[k] ?? "").trim().slice(0, MAX[k] ?? 200);
  if (!v.typ) return { fel: "Välj vad förfrågan gäller." };
  if (v.namn.length < 2) return { fel: "Skriv ditt namn." };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v.epost)) return { fel: "Skriv en giltig e-postadress." };
  if (v.typ === EVENT) {
    if (!v.event) return { fel: "Välj vilket event du vill anmäla dig till." };
    const n = Number(v.antal);
    if (!(Number.isInteger(n) && n >= 1 && n <= 20)) return { fel: "Ange antal platser (1–20)." };
  } else if (v.antal && !(Number(v.antal) >= 1)) return { fel: "Ange antal gäster som en siffra." };
  return { v };
}

// Svar för den som skickar utan JavaScript: en enkel sida med felet
const felsida = (fel) =>
  new Response(
    `<!doctype html><html lang="sv"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Något saknas – Mat på Fat</title><body style="font-family:system-ui,sans-serif;max-width:32rem;margin:15vh auto;padding:0 1rem;line-height:1.5"><h1>Något saknas</h1><p>${fel.replace(/[<>&]/g, "")}</p><p><a href="javascript:history.back()">Gå tillbaka till formuläret</a></p></body></html>`,
    { status: 400, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } },
  );

export default async (req) => {
  if (req.method !== "POST") return json({ fel: "Fel metod" }, 405);
  const somJson = (req.headers.get("accept") || "").includes("application/json");
  let d;
  try {
    const typ = req.headers.get("content-type") || "";
    d = typ.includes("application/json") ? await req.json() : Object.fromEntries(await req.formData());
  } catch {
    return somJson ? json({ fel: "Felaktig förfrågan" }, 400) : felsida("Felaktig förfrågan.");
  }

  // Fälla för spamrobotar: låtsas att allt gick bra
  if (d["bot-field"]) return somJson ? json({ ok: true }) : Response.redirect(new URL("/tack/", req.url), 303);

  const { v, fel } = kontrollera(d);
  if (fel) return somJson ? json({ fel }, 400) : felsida(fel);

  // Vidare till Netlify Forms (formuläret "offert" är registrerat vid bygget)
  const res = await fetch(new URL("/", req.url), {
    method: "POST",
    headers: {
      "content-type": "application/x-www-form-urlencoded",
      ...(req.headers.get("referer") ? { referer: req.headers.get("referer") } : {}),
      ...(req.headers.get("user-agent") ? { "user-agent": req.headers.get("user-agent") } : {}),
    },
    body: new URLSearchParams({ "form-name": "offert", ...v }).toString(),
    redirect: "manual",
  }).catch(() => null);
  if (!res || res.status >= 400) {
    console.error("Netlify Forms svarade", res?.status);
    const f = "Förfrågan kunde inte skickas just nu. Försök igen, eller mejla oss.";
    return somJson ? json({ fel: f }, 502) : felsida(f);
  }

  if (somJson) return json({ ok: true });
  const tack = new URL("/tack/", req.url);
  if (/^Kö/.test(v.bokning)) tack.searchParams.set("anmalan", "ko");
  else if (/^Bokad/.test(v.bokning)) tack.searchParams.set("anmalan", "bokad");
  return Response.redirect(tack, 303);
};

export const config = { path: "/api/forfragan" };
