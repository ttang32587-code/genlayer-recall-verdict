import { createClient, chains } from "https://esm.sh/genlayer-js@2.0.0-rc.3";
const CONFIG = {
  "contractAddress": "0xa1810652a78593762F56dB5cB3Bd332d8Fcf6de8",
  "chainIdHex": "0xf22d",
  "rpcUrl": "https://studio-dev.genlayer.com/api",
  "method": "check_recall",
  "fields": [
    "product_name",
    "model_or_lot",
    "source_url"
  ],
  "subchecks": [
    "product_match",
    "recall_action"
  ],
  "codeText": {
    "PRODUCT_AND_MODEL_IN_RECALL": "Product and model are inside the recall scope.",
    "SOURCE_SAYS_NOT_RECALLED": "The source affirmatively says there is no recall.",
    "MODEL_OR_PRODUCT_NOT_IN_RECALL_SCOPE": "A recall exists, but this model/product is outside its scope.",
    "PRODUCT_NOT_IN_SOURCE_SCOPE": "Product is outside the scope the source describes.",
    "INSUFFICIENT_SOURCE_EVIDENCE": "Source did not contain enough evidence to decide.",
    "FETCH_FAILED": "Source page could not be fetched/rendered.",
    "PAGE_EMPTY": "Source page rendered empty."
  },
  "labelHelp": {
    "RECALLED": "Product+model is in the recall",
    "NOT_RECALLED": "Source says not recalled",
    "NOT_INCLUDED": "Outside the recall scope",
    "UNRESOLVED": "Not enough evidence"
  },
  "badLabels": [
    "RECALLED"
  ],
  "midLabels": [
    "NOT_INCLUDED"
  ]
};
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
let account = null, records = [];
function setStatus(m){ $("status").textContent = m; }
function badgeClass(v){ if(CONFIG.badLabels.includes(v))return "badge bad"; if(CONFIG.midLabels.includes(v))return "badge mid"; if(v==="UNRESOLVED")return "badge na"; return "badge"; }
async function loadRecords(){
  $("records").innerHTML = '<p class="mut">Loading on-chain records…</p>';
  try{
    const client = createClient({ chain: chains.studioDevnet });
    const count = await client.readContract({ address: CONFIG.contractAddress, functionName: "get_count", args: [] });
    const raw = await client.readContract({ address: CONFIG.contractAddress, functionName: "get_records", args: [0, 50] });
    records = typeof raw === "string" ? JSON.parse(raw || "[]") : raw;
    $("count").textContent = String(count);
    if(!records.length){ $("records").innerHTML = '<p class="mut">No records yet — submit the first one above.</p>'; return; }
    $("records").innerHTML = records.map((r)=>`
      <div class="rec" data-id="${esc(r.id)}">
        <span class="${badgeClass(r.verdict)}">${esc(r.verdict)}</span>
        <strong>#${esc(r.id)}</strong>
        <span class="mut">${esc(CONFIG.labelHelp[r.verdict]||"")} · ${esc(r.reason_code)}</span>
        <div class="mut">${esc(r[CONFIG.fields[0]]||"")} · ${esc(r[CONFIG.fields[1]]||"")}</div>
        <div class="mut">${CONFIG.subchecks.map((s)=>esc(s)+": "+esc(r[s])).join(" · ")}</div>
      </div>`).join("");
    document.querySelectorAll(".rec").forEach((el)=>el.addEventListener("click",()=>showDetail(Number(el.dataset.id))));
  }catch(e){ $("records").innerHTML = `<p class="mut">Could not load records: ${esc(e.message||e)}</p>`; }
}
function showDetail(id){
  const r = records.find((x)=>Number(x.id)===id); if(!r) return;
  $("detail").style.display = "block";
  $("detail").innerHTML = `<h2>Record #${esc(r.id)} <span class="${badgeClass(r.verdict)}">${esc(r.verdict)}</span></h2>
    <div class="kv"><b>Meaning:</b> ${esc(CONFIG.labelHelp[r.verdict]||"")}</div>
    <div class="kv"><b>Reason code:</b> <code>${esc(r.reason_code)}</code> — ${esc(CONFIG.codeText[r.reason_code]||"")}</div>
    ${CONFIG.subchecks.map((s)=>`<div class="kv"><b>${esc(s)}:</b> <code>${esc(r[s])}</code></div>`).join("")}
    ${CONFIG.fields.map((f)=>`<div class="kv"><b>${esc(f)}:</b> ${/^https:/.test(r[f]||"")?`<a href="${esc(r[f])}" target="_blank" rel="noopener noreferrer">${esc(r[f])}</a>`:esc(r[f])}</div>`).join("")}
    <div class="kv"><b>Submitter:</b> <code>${esc(r.submitter)}</code></div>`;
  $("detail").scrollIntoView({behavior:"smooth"});
}
async function ensureChain(){
  try{ await window.ethereum.request({method:"wallet_switchEthereumChain",params:[{chainId:CONFIG.chainIdHex}]}); }
  catch(e){ if(e.code===4902){ await window.ethereum.request({method:"wallet_addEthereumChain",params:[{chainId:CONFIG.chainIdHex,chainName:"GenLayer Studio Devnet",nativeCurrency:{name:"GEN",symbol:"GEN",decimals:18},rpcUrls:[CONFIG.rpcUrl]}]}); } else throw e; }
}
async function connect(){
  if(!window.ethereum){ setStatus("No EVM wallet found. Install MetaMask (or similar) to submit — reading records works without one."); return null; }
  const accounts = await window.ethereum.request({method:"eth_requestAccounts"});
  account = accounts[0]; await ensureChain();
  $("wallet").textContent = account;
  setStatus("Wallet connected on Studio Next (61997): " + account);
  return account;
}
async function computeFees(){
  const res = await fetch(CONFIG.rpcUrl,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({jsonrpc:"2.0",id:1,method:"sim_getFeeConfig",params:[]})});
  const cfg = (await res.json()).result;
  const dist = {...cfg.defaultFees.distribution};
  const base = BigInt(dist.executionBudgetPerRound), mult = 20n;
  dist.executionBudgetPerRound = (base*mult).toString();
  return { distribution: dist, feeValue: (BigInt(cfg.defaultFees.feeValue)+base*(mult-1n)).toString() };
}
async function submit(ev){
  ev.preventDefault();
  const values = CONFIG.fields.map((f)=>$(f).value.trim());
  if(!/^https:\/\/\S+\.\S+$/.test(values[2])){ setStatus("Source URL must be a public https URL."); return; }
  if(values[0].length<2 || values[1].length<1){ setStatus("Please fill in every field."); return; }
  const btn = $("submitBtn"); btn.disabled = true;
  try{
    if(!account){ if(!(await connect())) return; } else await ensureChain();
    const client = createClient({ chain: chains.studioDevnet, account, provider: window.ethereum });
    setStatus("Submitting transaction… confirm in your wallet. Consensus (validators fetch the source page + LLM) usually takes 20–90s.");
    const hash = await client.writeContract({ address: CONFIG.contractAddress, functionName: CONFIG.method, args: values, fees: await computeFees() });
    setStatus("Transaction pending: " + hash + "\nWaiting for FINALIZED…");
    const receipt = await client.waitForTransactionReceipt({ hash, status: "FINALIZED", interval: 3000, retries: 90 });
    setStatus("Finalized ✓ tx " + hash + " status " + (receipt.statusName||receipt.status||"FINALIZED") + "\nRefreshing records…");
    await loadRecords();
    if(records.length) showDetail(Number(records[0].id));
  }catch(e){ setStatus("Error: " + (e.message||String(e))); }
  finally{ btn.disabled = false; }
}
$("connectBtn").addEventListener("click",()=>connect().catch((e)=>setStatus("Error: "+(e.message||e))));
$("refreshBtn").addEventListener("click",loadRecords);
$("form").addEventListener("submit",submit);
loadRecords();
