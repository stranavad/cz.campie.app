# Campie

A hosted, multi-tenant platform on which camp organisations run their own registration, payments, consents and camp-time records.

## Language

### Tenancy

**Organisation**:
A camp-running legal entity that signed up to the platform; the unit of tenancy, data ownership and billing.
_Avoid_: Tenant, account, client

**Camp**:
A programme an Organisation runs, owning its registration form, declarations, Consents, Document types and branding.
_Avoid_: Event, programme

**Turnus**:
One run of a Camp with its own dates, place, capacity, age limits, Registration window and price list.
_Avoid_: Session, term, běh

**Owner**:
A member of an Organisation holding every permission plus organisation settings, users, payment keys, support access and erasure; there may be several, never none.
_Avoid_: Admin (an admin is any member), statutár, superuser

**Platform operator**:
The person running the platform, who approves and suspends Organisations and reaches their data only through a support grant.
_Avoid_: Superadmin, root, platform admin

**API key**:
An Organisation-scoped, Owner-managed secret credential used server-to-server by an external website to run the versioned public registration API for that Organisation's Camps.
_Avoid_: M2M token, M2M key, integration secret, bearer token

**Webhook**:
An Organisation-scoped, Owner-managed HTTPS endpoint that receives signed JSON notifications for selected operational events.
_Avoid_: Callback, hook, integration

### Registration

**Registration**:
One submission by guardians to one Turnus, holding one or more Participants who all attend it.
_Avoid_: Application, přihláška (that is the PDF), order

**Guardian**:
A legal guardian (zákonný zástupce) who submits a Registration and reaches it through the guardian portal; a Registration has one or two.
_Avoid_: Parent, rodič, user

**Participant**:
One child within a Registration; either Registered or Cancelled.
_Avoid_: Child (in data), camper, attendee

**Cancelled**:
A Participant whose place was released by an admin; the record and its money stay untouched.
_Avoid_: Deleted, withdrawn, storno

**Erased**:
A Registration reduced by the Owner to an anonymous accounting tombstone: personal data and files gone, price lines and payment ledger kept.
_Avoid_: Deleted, removed, GDPR delete

### Money

**Variable symbol** (VS):
The 8-digit number identifying a Registration's bank payments within its Organisation: two digits of the submission year, six random.
_Avoid_: Registration number, payment ID

**Deposit**:
A per-child part of the price, set per Turnus, that a guardian may pay first with the rest due by the balance due date; zero means the Turnus has none.
_Avoid_: Záloha (in code), advance, down payment

**Overdue**:
A Registration whose amount due now is unpaid past its due date.
_Avoid_: Late, unpaid (unpaid is a payment status)

**Paid extra**:
A form answer that adds a fixed amount per child, such as transport or a t-shirt.
_Avoid_: Add-on, příplatek (in code)

**Claimed discount**:
A form answer that takes a fixed amount off per child and that the camp may need to verify, such as a returning-camper discount.
_Avoid_: Discount type, věrnostní sleva (in code)

**Sibling discount**:
A fixed per-child amount off when one Registration holds more than one Participant, applied to every child or from the second child as the Camp chooses.
_Avoid_: Family discount

**Discount code**:
A Camp-defined code giving a percentage or fixed amount off, with a usage limit and optional expiry.
_Avoid_: Coupon, voucher, promo code

**Price adjustment**:
A manual plus or minus amount with a note that an admin adds to a Registration, used for one-off discounts, storno fees and removing a Cancelled Participant's price.
_Avoid_: Correction, manual discount

**Correcting payment**:
A ledger entry that reverses or reduces an earlier payment, used for refunds; payments are never deleted.
_Avoid_: Refund entry, negative payment

**Invoice request**:
A Guardian's request that the camp invoice a stated part of a Registration's price to a company with the given billing details; the camp issues the invoice itself.
_Avoid_: Employer payment, faktura, invoice

### Availability

**Registration window**:
The period, as Prague date and time, during which a Turnus accepts Registrations from guardians; either end may be open.
_Avoid_: Signup period, deadline

**Age on start**:
A child's completed years on the Turnus start date, the age that limits, Oddíly and printouts use.
_Avoid_: Current age, age at registration

**Selected Turnus**:
The Turnus currently chosen by an admin in the sidebar; drives Turnus-scoped lists, Oddíly, Health views, Printouts and Táborová pošta.
_Avoid_: Active Turnus, current Turnus

### Consents, documents and health

**Consent**:
A versioned legal agreement defined per Camp (with information, must-agree and yes/no items and optional attached PDF) that a Guardian signs per Participant by typing their name and place.
_Avoid_: Waiver, GDPR form, permission slip

**Withdrawn**:
The state of a withdrawable Consent after a Guardian revokes their current signature; the signed PDF is kept as proof and the Participant is no longer treated as consenting.
_Avoid_: Cancelled consent, deleted signature

**Declined item**:
A `yes/no` item answered "no" on a Participant's current Consent signature, surfaced on the Declined items overview (alongside Withdrawn and unsigned Consents).
_Avoid_: Opt-out, refusal

**Document type**:
A Camp-level download file or upload requirement (optionally flagged as health data and optionally linked to a generated _Posudek_ or _Bezinfekčnost_ template).
_Avoid_: Attachment type, file template

**Health record**:
A Camp-configured, encrypted digital health form per Participant (preset via the form engine plus medications and medical attachments) with states Not done, In progress and Filled (digital or on paper).
_Avoid_: Medical form, zdravotní karta

**Camp health log**:
The append-only, encrypted clinical record of a Turnus containing Health incidents (with encrypted revision history and soft cancellations) and Ticks.
_Avoid_: Infirmary log, medical journal

**Health incident**:
One append-only clinical entry in the Camp health log (what happened, what was done, signer, occurred time, optional Guardian wording and visibility toggle); edits add revisions and mistakes are soft-cancelled with a reason.
_Avoid_: Injury log, medical event

**Tick**:
A tick finding recorded in the Camp health log as coordinates on the front/back body diagram with removal status, numbered sequentially per Participant and never shown in the Guardian portal.
_Avoid_: Bite marker

### Camp-time operations

**Oddíl** (plural **Oddíly**):
A named group of Participants within a Turnus, optionally led by one or more Vedoucí; Participants without one sit in **Unassigned**.
_Avoid_: Cabin, team, squad, bunk

**Friend preference**:
A symmetric admin-managed link between two Participants in the same Turnus indicating they should be placed in the same Oddíl; kept separate from the form's free-text `campFriend` answer.
_Avoid_: Buddy request

**Vedoucí**:
A Camp staff member record (separate from an admin login) assigned to Turnusy and optionally to one Oddíl per Turnus, holding optional encrypted rodné číslo, Leader documents and per-Turnus 2027 _výpis z rejstříku trestů_ verification.
_Avoid_: Counsellor, staff login, admin

**Leader document**:
An encrypted file attached to a Vedoucí with a display name; deleting it removes both the database row and the stored object immediately.
_Avoid_: Staff attachment

**Printout**:
An asynchronously generated, encrypted operational PDF for a Turnus (such as _Nástupní listina_, Declined items overview, _Oddíly_ overview, _Karta oddílu_, Health summaries, medication schedule, Camp health log or _Bezinfekčnost vedoucích_) that expires automatically.
_Avoid_: Report, export PDF

**Camp letter** (_Táborová pošta_):
An encrypted online letter (recipient title, message, optional back-side photo, chosen target delivery date) written by a Guardian, `access email` or relative share link during the Turnus letter window for camp staff to print 2-up on A5 and hand to the Participant; the writer's email is visible to admins only and never printed.
_Avoid_: E-mail to camper, postcard message

### Accountability

**Audit entry**:
An append-only record in an Organisation's audit log of one change, health-data view or sensitive export: who did it (admin, Guardian, Platform operator or system), what, to which record and when.
_Avoid_: Log line, event, history item
