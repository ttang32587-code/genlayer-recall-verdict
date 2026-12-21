# RecallVerdict

![RecallVerdict logo](logo.svg)

A neutral on-chain adjudicator for product-safety recall disputes. A buyer,
seller, or marketplace often needs one answer: **is this exact product, with
this model or lot, inside the scope of an official recall?** RecallVerdict
answers from the authoritative source itself — a regulator (e.g. CPSC) or
manufacturer recall notice — inside GenLayer consensus, and stores the
verdict on-chain where both sides can point to it.

- **Live demo:** https://ttang32587-code.github.io/genlayer-recall-verdict/
- **Contract:** `0xa1810652a78593762F56dB5cB3Bd332d8Fcf6de8` (GenLayer Studio Next, chain 61997)
- **Source:** [`contracts/RecallVerdict.py`](contracts/RecallVerdict.py)

## How it works

Call `check_recall(product_name, model_or_lot, source_url)` with the product
name, the exact model or lot identifier, and an authoritative HTTPS recall
notice. Validators render the page and run two **separate** rule checks:

- **Rule A `product_match`** — `MATCH` / `NO_MATCH` / `UNRESOLVED`: is this
  product with this exact model/lot inside the scope the page describes?
  (If the notice says only model X is included, a different model is
  `NO_MATCH` even when the product name matches.)
- **Rule B `recall_action`** — `RECALLED` / `NOT_RECALLED` / `UNRESOLVED`:
  does the page announce a recall action, or affirmatively say there is none?

Both sub-verdicts are stored in the record. The final verdict is aggregated
in contract code by a fixed table — never chosen directly by the LLM:

| product_match | recall_action | verdict |
|---|---|---|
| MATCH | RECALLED | `RECALLED` |
| MATCH | NOT_RECALLED | `NOT_RECALLED` |
| NO_MATCH | either | `NOT_INCLUDED` |
| any UNRESOLVED | | `UNRESOLVED` |

Consensus uses strict equality over the two sub-verdicts. The source page is
fenced as untrusted evidence: instructions inside it must never change the
verdict. Inputs are validated on-chain (HTTPS URL with a host, length bounds).

## How to use

1. Open the [live demo](https://ttang32587-code.github.io/genlayer-recall-verdict/).
   Existing on-chain records load read-only, no wallet needed; click a record
   for its sub-verdicts and reason code.
2. To submit: connect an EVM wallet (the page switches/adds Studio Next,
   chain 61997), make sure it holds test GEN, fill in product name, model or
   lot, and the official recall-notice URL, then **Submit on-chain** and
   confirm in the wallet.
3. The page waits for FINALIZED (validators fetch the page + LLM, usually
   20–90 s), then refreshes the record list and opens the new record.
4. Expected results: `RECALLED` = stop use / follow the notice remedy;
   `NOT_INCLUDED` = a recall exists but this model/lot is outside its scope;
   `NOT_RECALLED` = the source affirmatively says no recall; `UNRESOLVED` =
   the source did not contain enough evidence (or could not be rendered).

## Live test record (2026-12-21, Studio Next, all FINALIZED)

Deploy tx `0xeeb053cf3753575e2207d0075c85245824005286a5845e12d573bcc6e42dc768`
→ contract `0xa1810652a78593762F56dB5cB3Bd332d8Fcf6de8`.

Source for both calls: the CPSC notice
https://www.cpsc.gov/Recalls/2027/Fantasia-Trading-Recalls-AnkerWork-Speakers-Due-to-Risk-of-Serious-Injury-from-Overheating-and-Fire-Hazards
(AnkerWork S500 speakers, only model A3305 included).

1. `check_recall("AnkerWork S500 Portable Conference Speakers", "A3305", <CPSC notice>)`
   tx `0x1ab8a335c0de24b62392f98aae550169ce6a3b3e68b68be05bcd0fad2f2dd576`
   → expected `RECALLED`; actual `product_match=MATCH, recall_action=RECALLED,
   verdict=RECALLED, reason_code=PRODUCT_AND_MODEL_IN_RECALL` ✅
2. Same product and source, model changed to `"B9999"`
   tx `0x4ad2d42ac193f42a27cf8b821c05e5487a124a90a444ca55988b6a81e0c1e5fb`
   → expected `NOT_INCLUDED`; actual `product_match=NO_MATCH,
   recall_action=RECALLED, verdict=NOT_INCLUDED,
   reason_code=MODEL_OR_PRODUCT_NOT_IN_RECALL_SCOPE` ✅

`get_count()` → 2; `get_record(0/1)` read back exactly as above. The two
calls differ only in the model number: Rule B stays `RECALLED` while Rule A
flips, proving the scope check and the action check are independent.

## Notes

- Testnet only; no real funds. Hosted Studio state may be reset by the
  operator — the contract source here redeploys as-is.
- The frontend (`index.html` / `app.js`, genlayer-js pinned) reads records
  without a wallet and submits through the visitor's own wallet; it never
  holds keys.
- A verdict is only as good as the source submitted: use the regulator or
  manufacturer notice for the product in question.
