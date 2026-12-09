# SPEC: Wasatch Provisions Dealer Claims

## 1. Problem
Dealers send about 60 damage and return claims a week through the portal form or the support inbox. Reps track them in a shared spreadsheet, photos get buried in email, and AMs approve big credits by email reply. Result: the same order line has been credited twice, about 1 in 3 claims arrives missing photos or an order number, about 1 in 10 is routed wrong, nobody trusts the status, and credits over $500 wait up to 3 days on an AM.

## 2. Roles
| Role | Who | May do | May never do |
|---|---|---|---|
| dealer | ~300 shops | File claims, add photos, see own claims | See another dealer's claims; set route, status or credit |
| rep | 4 reps | Read all claims, pick route, set credit, approve credits up to $500 | Approve any credit over $500 |
| lead | Sam | Everything a rep can, plus handle "needs lead" claims | Approve any credit over $500 |
| am | 3 account managers | Approve credits over $500 | Approve a credit they created |
| finance | Priya's team | See approved credits and amounts (read-only) | Change any claim or credit |

Login service: Supabase Auth. Roles live in `profiles` and are read from the database on every request.

## 3. Records (Supabase Postgres)
- dealers: id, name, email
- products: sku, name, unit_price, is_seasonal, season_end, safety_rated (yes / no / unknown)
- orders / order_lines: loaded from the overnight portal export (order_no, dealer_id, delivered_on, invoiced_on, sku, qty, unit_price)
- claims: id (R-xxx), dealer_id, order_line_id, qty, reason, carton_damaged, status, suggested_route, final_route
- claim_photos: claim_id, path (Supabase Storage, private bucket)
- credits: claim_id, order_line_id, route, amount, created_by, approved_by, approved_at
- profiles: user_id, full_name, role, dealer_id

## 4. The rule that must never break
**An order line can be credited only once.** `credits.order_line_id` is UNIQUE (`one_credit_per_order_line`), and the trigger fills the order line from the claim, so a second credit on the same line is refused however the claim arrived.

Also enforced in the database:
- A credit over $500 can't be approved unless the approver is an AM, and that AM didn't create it.
- You can only approve as yourself; an approved credit can't be changed.
- A claim is "approved" or "awaiting AM" only when a real credit says so.
- Row-level security: a dealer reads and files only its own claims; finance reads approved credits only; nobody can delete.

## 5. Features
1. Dealer claim form: email + password or an emailed sign-in link; damage claims won't send without a photo.
2. One credit per order line (rule above); a claim on an already-claimed line is flagged at intake.
3. Route suggestion from handbook rules (`lib/route.ts`):
   - damage with no photos → needs info
   - transit damage reported more than 10 business days after delivery → needs lead
   - retail box crushed, carton fine → packaging credit (15%) or new packaging, dealer's choice
   - unit damaged in transit → replacement; dealer keeps the unit until settled
   - carton not damaged → likely defect → needs lead
   - safety rating unknown → needs lead; safety item → never resold
   - unopened return within 120 days of invoice → return with 10% restocking fee
   - seasonal item after season_end → deny
   - opened stock → deny; defect, lost delivery, anything else → needs lead
4. Approval queue: credits over $500 wait for any AM; finance sees approved credits read-only.
5. MCP server at `/api/mcp` so an AI client can use the product as one configured account.

Cut: Monday summary email and dealer email updates.

## 6. Done means
- [x] Creating a second credit for the same order line fails with a database error, from the app and from the MCP server.
- [x] A rep approving a credit over $500 is refused; an AM approving it succeeds.
- [x] An AM cannot approve a credit they created.
- [x] Dealer A signed in sees zero of Dealer B's claims.
- [x] The claim form will not send a dealer's damage claim without a photo.
- [x] Training cases R-103, R-104, R-106, R-109, R-111 get the routes Sam gave.
- [x] Held-out cases R-101, R-102, R-108 route correctly; R-105, R-107, R-110, R-112 go to "needs lead."
- [x] Finance can read approved credits and cannot edit anything.
- [x] /api/health returns 200 when the app and database are up, 503 when not.
