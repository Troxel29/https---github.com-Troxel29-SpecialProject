# Special Project Requirements Draft

## Working title

**DGC Finance: Transparent Advance Purchase Planning and Chart of Accounts Lookup**

Prepared as a team handoff for the Special Project proposal and report. This is a draft: confirm organizational facts, workflow rules, costs, and user needs through the investigation before treating them as findings.

## 1. Introduction and project overview

The project proposes improving a web-based finance workspace for the Department of Government Chemist (DGC), Jamaica. The system is intended to help staff submit and track purchase needs, including planned purchases for a future month or financial year, while helping Accounts assess funding needs and confirm account classifications before a purchase proceeds.

The project will document and evaluate the existing finance application, identify gaps through user research, and implement or recommend a clearly scoped solution. It is an academic IT systems-development project, not a replacement for the Government of Jamaica's official accounting or procurement processes.

## 2. Organization overview

Describe DGC's mandate, organizational structure, finance/procurement responsibilities, and the departments involved using approved company information and reliable sources. Confirm the facts with the organization; do not treat this draft as an authoritative company profile.

## 3. Problem statement

Staff currently rely on recurring meetings and informal communication to discuss what their departments may need to purchase. This can make it difficult for Accounts to see upcoming costs early, plan for expensive items or future projects, compare requests consistently, and communicate decisions and funding status transparently. Staff may also have difficulty identifying the correct Government of Jamaica Chart of Accounts code for an item.

The resulting problem is limited visibility and inconsistent advance planning of departmental purchase needs. The investigation should establish how often this occurs, which roles are affected, and what delays, duplicated effort, or planning risks result; do not claim quantified impacts until evidence has been gathered.

## 4. Proposed solution

Provide a shared, role-based finance workspace where staff can submit purchase needs as soon as they are known, including needs planned for a future date or project. Accounts can review the estimates, check funding availability, confirm the applicable account code, and pass requests through the appropriate review and approval stages. Requesters can see the recorded status and review notes.

The solution should support transparent planning without implying that an advance request is a purchase authorization, approved budget, or commitment to spend. Final procurement and payment remain subject to the organization's applicable policies and approvals.

### Chart of Accounts lookup recommendation

The current application already provides a live search field for account names, descriptions, keywords, and code numbers, and the purchase-request form has code suggestions. A separate conversational chatbot is not necessary for the initial scope: a well-labelled, accessible search is simpler, easier to verify, and less likely to invent an accounting code. Consider a small “Need help?” panel later only if user research shows that search alone is insufficient; it should return cited, verified matches and direct uncertain cases to Accounts.

The bundled lookup now contains 1,002 unique economic-classification codes extracted from sections 11.3–11.11 and the accrual-accounting-only provisions on printed page 157 of the **GOJ Chart of Accounts Manual 2018**. This is a source-based object/economic classification lookup, not the complete Chart of Accounts: a full transaction code also combines context-specific organization, fund source, function, programme, activity/project, and location segments. The Ministry of Finance and the Public Service's Chart of Accounts resource page also lists **Revised Chart of Accounts – Circular #24**. Accounts should confirm whether later circulars or DGC accounting policy change any code before the lookup is used for posting:

- [MOFPS Chart of Accounts resources](https://www.mof.gov.jm/resources-chart-of-accounts/)
- [GOJ Chart of Accounts Manual 2018 (PDF)](https://www.mof.gov.jm/wp-content/uploads/goj-coa-manual-2018.pdf)

Do not infer a code from an item name or present a possible classification as a verified code. Where the correct code is not yet verified, the system should clearly mark it as pending Accounts classification rather than block the user from recording an advance planning need.

## 5. Project objectives

1. Investigate how departments currently identify, discuss, submit, and approve purchase needs.
2. Define requirements for advance requests, including large and future-year projects.
3. Make request status, funding-review outcomes, and decision notes visible to authorized users.
4. Provide a searchable, source-attributed Chart of Accounts reference and a controlled way to handle unverified classifications.
5. Model and document the proposed system using DFDs, a website structure/storyboard, an ERD, a data dictionary, I/O designs, and program logic.
6. Evaluate usability, feasibility, and whether the system reduces reliance on meetings and informal follow-up.

## 6. Scope

### In scope

- Role-based access for requesters, Accounts, designated reviewers/approvers, and administrators.
- Submission of a planned purchase with item/service, purpose, estimated amount, department/project, requested date or period, and supporting details.
- Early funding assessment for requests without an available allocation.
- Request review, status tracking, notes, code confirmation, and approval/payment-stage tracking.
- Search of verified Chart of Accounts data by code or descriptive text.
- Reporting or views that help Accounts identify upcoming requests and estimated funding needs.
- User and technical documentation, testing, training, and project closure.

### Out of scope unless approved by the supervisor and organization

- Replacing official procurement, accounting, payroll, or government financial systems.
- Automatically approving purchases, changing official account codes, or guaranteeing funding.
- Treating chatbot output or search results as final accounting advice.
- Integrating with external government systems or processing payments.

## 7. Stakeholders and proposed roles

| Stakeholder | Interest / responsibility |
|---|---|
| Department staff/requesters | Describe needs early, provide accurate estimates and justifications, and follow request status. |
| Department managers/reviewers | Check business need, priority, and completeness before or during review. Confirm actual review roles during investigation. |
| Accounts staff | Maintain allocation information, assess funding, verify codes, record review notes, and support financial planning. |
| DGC leadership/designated approvers | Make decisions within delegated authority and review requests requiring approval. |
| IT/system administrator | Manage accounts, access, availability, backups, and technical support. |
| Project team and supervisor | Gather evidence, agree scope, design and test the solution, and produce the report. |

## 8. Preliminary investigation and data gathering

Use at least two suitable methods, and include completed instruments and evidence in the report appendix. Obtain permission before collecting organizational or personal information.

### Interview sheet (draft prompts)

- What steps are followed from identifying a purchase need to receiving a decision?
- How are monthly meetings used, and what information is recorded afterward?
- How are large, one-off, or next-financial-year projects raised today?
- What information does Accounts need to forecast or assess a request?
- Who checks a request, assigns/validates its account code, and approves it?
- How do staff learn the current request status or reasons for a decision?
- What delays, repeated work, or misunderstandings occur? Please give a recent example.
- What information should be visible only to particular roles?
- What would make staff trust and regularly use a shared system?

### Questionnaire (draft topics)

Ask respondents about role/department, frequency and timing of purchase planning, current submission channels, experience locating account codes, difficulty providing estimates, visibility of request status, preferred notifications, and the usefulness of advance project requests. Use neutral wording, an appropriate sample, and avoid collecting unnecessary sensitive data.

### Observation

With permission, observe a regular purchase-planning meeting or a representative request review. Record the steps, participants, documents, decisions, hand-offs, and delays. Do not record confidential details unless expressly authorized.

### Document review

Review approved request forms, meeting minutes, budget/allocation procedures, procurement policies, relevant Chart of Accounts manuals/circulars, and existing system screens/workflows. Record document title, date/version, owner, and how each item informs a requirement.

### Evidence-to-requirement log

For each finding, record its source/method, a concise finding, affected stakeholder, resulting requirement, and any uncertainty requiring follow-up. Separate observed facts from assumptions.

## 9. Detailed analysis: requirements

### Functional requirements

- **FR-01 – Sign-in and roles:** The system shall authenticate users and restrict functions/data according to assigned organization membership and role. Public self-registration shall be disabled; only an IT Administrator shall create accounts and assign roles.
- **FR-02 – Submit a planned need:** An authorized requester shall submit an item/service, purpose, department/project, needed-by date, report month, and estimated JMD amount for each applicable week (Weeks 1–5); the system shall calculate the monthly total and charge the request to the selected department's allocation.
- **FR-03 – Future planning:** The system shall accept advance requests for a future month or financial year, including a proposed project title, expected timing, and estimated total cost.
- **FR-04 – Early funding assessment:** If an allocation is not yet available for the selected period, the requester shall be able to submit the request for a clearly labelled funding assessment rather than presenting it as approved spending.
- **FR-05 – Account-code lookup:** Users shall search verified account entries by code or name/keyword and see the code, description, source, and verification status. Numeric code-prefix searches shall show all matching descendant codes.
- **FR-06 – Unverified code handling:** If no verified match exists, the requester shall still be able to record the planning need as “code pending Accounts classification”; Accounts shall resolve the classification before the request advances to a stage requiring a confirmed code.
- **FR-07 – Review and decisions:** HR and Analytic & Advisory requests shall go to Accounts first. Accounts shall check the appropriate department allocation and account code, then route the request to the authorized head of department (currently represented by the DGC leadership role) for approval or rejection. Approval shall be followed by the organization's normal purchasing process; the app shall not itself make purchases.
- **FR-08 – Status tracking:** Requesters shall see their requests, current status, key review notes, and decision history. Authorized reviewers shall see requests assigned to their review stage.
- **FR-09 – Upcoming needs view:** Accounts and authorized managers shall be able to review upcoming requests by department, date/financial year, status, estimated value, and project.
- **FR-10 – Allocation and funding visibility:** Authorized Accounts staff shall maintain separate, date-based allocations for HR and Analytic & Advisory and view estimated commitments/remaining amounts against the correct allocation without treating an unapproved request as an actual expenditure.
- **FR-11 – Audit history:** The system shall record who submitted or changed a request, the action, its time, and any decision note.
- **FR-12 – Validation and feedback:** The system shall validate required fields, dates, amounts, and code-selection state and show actionable errors without losing entered information.
- **FR-13 – Departmental request summary:** Authorized Accounts and other permitted users shall be able to review the HR allocation group (HR, IT, and Accounts) and Analytic & Advisory requests for a selected month together in one on-screen table and optionally download the summary as an Excel-compatible worksheet, while keeping the groups separate. The summary shall show account-code segments, descriptions, weekly amounts, totals, and request status/details. It is an internal planning/review aid, not the final monthly report Accounts prepares and sends to the Ministry of Finance.

### Non-functional requirements

- **NFR-01 – Security:** Enforce authentication, role-based authorization, secure session handling, and server-side validation for all protected operations.
- **NFR-02 – Privacy:** Show only organization- and role-authorized records; minimize collected personal/confidential information.
- **NFR-03 – Auditability:** Preserve a traceable history of request and review actions.
- **NFR-04 – Usability:** Use clear labels, Jamaican-dollar amounts, understandable status text, and mobile-friendly layouts; allow code lookup without requiring accounting jargon.
- **NFR-05 – Accessibility:** Support keyboard navigation, visible focus, semantic labels, readable contrast, and screen-reader status announcements.
- **NFR-06 – Accuracy:** Clearly distinguish verified codes from suggestions or pending classifications; show the source/version and last verification date.
- **NFR-07 – Reliability:** Failed saves or server errors shall be reported clearly; the system shall not display a success state when data was not saved.
- **NFR-08 – Performance:** Agree measurable response-time targets with users and verify them under representative use before acceptance.
- **NFR-09 – Maintainability:** Keep code data source-attributed and structured so authorized updates can be reviewed and tested.
- **NFR-10 – Compatibility:** Identify and test the browsers/devices used by the organization; document the supported environment.

## 10. Process models and website design

Include the following in the report:

- **Context DFD:** Requester, Accounts, department reviewer, approver, administrator, and the finance planning system.
- **Level 1 DFD:** Submit request; validate and classify; assess funding; review/approve; track status; report upcoming needs.
- **Website structure:** Sign-in → Finance workspace → Requests & allocations → New request / My requests / Review queue / Upcoming needs; Chart of Accounts search; administration.
- **Storyboard:** At minimum, illustrate (1) searching for a code, (2) submitting a future project request with estimated cost, (3) Accounts reviewing an unallocated request and code, and (4) the requester viewing the decision/status.
- Label external/manual processes clearly; the proposed system does not itself authorize procurement or payment outside its approved workflow.

## 11. Data model and preliminary data dictionary

Produce an ERD showing users, organizations, memberships/roles, allocations, purchase requests, request events/reviews, and Chart of Accounts entries. Confirm final entities against the approved scope.

| Entity / field | Purpose |
|---|---|
| User | Login identity and display name. |
| Organization membership | Connects a user to an organization and assigned role. |
| Department allocation | Department, covered period, allocated amount, and creator. |
| Purchase request | Requester, department/project, item/service, purpose, estimate/currency, requested period, account code and verification state, funding-assessment flag, and current status. |
| Request event | Request, actor, action, note, and timestamp for audit history. |
| Chart of Accounts entry | Official code, name/description, classification, source document/version, source location, verification date/status, and searchable keywords. |

The current application already contains finance-workspace tables for users, organizations/memberships, allocations, purchase requests, and request events. Treat the table above as a proposed logical model, not a final physical schema. Include data types, key/relationship, required/optional status, constraints, and example values in the report's complete data dictionary.

## 12. Hardware and software requirements

Document actual deployment details with the organization. The current application is a browser-based system using HTML/CSS/JavaScript, a PHP API, and a MySQL database. The report should specify the tested client browser/device, web server/PHP version, MySQL version, hosting/network assumptions, backup approach, and administrator access needs. Minimum client hardware and connectivity should be based on the devices available to target users, not guessed.

## 13. Design, I/O, and program logic

### Proposed screens

- Sign-in and role-appropriate finance workspace.
- New advance purchase/project request.
- Code search/results/detail, showing source and verification state.
- Requester request list and detail/status history.
- Accounts funding/code-review queue.
- Upcoming requests and estimated funding summary.
- Administration for users, roles, and allocation periods.

### I/O design

For each screen/report, list inputs, validation, outputs, permissions, empty/error states, and accessibility behavior. Key inputs include item/project description, purpose, department, estimated amount in JMD, requested period, supporting justification, and account-code selection or pending-classification state.

### Pseudocode: advance request

```text
WHEN requester submits a planned purchase:
    validate required details, amount, and requested period
    find a verified account-code match, if one was selected
    save the request as a planning/funding assessment
    set code status to verified or pending Accounts classification
    route it to the authorized initial review stage
    record the submission in the audit history
    show the requester the saved request ID and current status

WHEN Accounts reviews the request:
    verify the estimate, funding period, and account classification
    record a decision and explanatory note
    if code is unverified, keep request from advancing to code-dependent approval
    update status and audit history
    notify authorized users or show the updated status
```

## 14. Feasibility study

Treat these as preliminary questions, not final findings.

| Type | Initial assessment to verify |
|---|---|
| Technical | The existing PHP/MySQL web application provides a starting point for forms, role-based workflows, and code search. Confirm hosting, backups, security, access, and ability to maintain an authoritative code dataset. |
| Economic | Estimate team/developer time, hosting, support, training, and data-maintenance costs. Compare these with potential savings in meeting/follow-up effort and improved planning; do not claim savings without evidence. |
| Operational | The solution fits the stated need for earlier, more transparent planning, but adoption depends on an agreed review workflow, clear role ownership, staff training, and management support. Validate with users. |
| Schedule | A scoped prototype can be planned around the course deadline. Confirm the actual timeline, team capacity, supervisor approvals, research permissions, and time needed to verify the full code set. |
| Legal/policy and security | Confirm data-handling, procurement, financial approval, retention, and access policies with the organization before using real records. |

### Feasibility findings (to complete after investigation)

For each type, summarize evidence, constraints, mitigation, residual risk, and go/no-go conclusion. Include realistic cost/resource estimates and project schedule. Do not mark the project feasible solely because a prototype runs locally.

## 15. Anticipated benefits and evaluation

Potential benefits to test include earlier visibility of large/future needs, better-informed funding discussions, fewer repeated status inquiries, more consistent request records, improved transparency of review decisions, and quicker discovery of verified account codes.

Establish baseline and post-test measures with the organization, such as time to prepare a consolidated planning list, proportion of requests with complete information, number of status follow-ups, code lookup success rate, and user satisfaction. Report the method and sample; do not present expected benefits as achieved results.

## 16. Testing and acceptance

- Verify that authorized and unauthorized roles see the correct screens and records.
- Test future dates, missing allocations, early funding assessment, pending code classification, invalid amounts, and duplicate/overlapping periods.
- Confirm each review decision updates status and audit history correctly.
- Test searching by full/partial code, name, and keyword, including no-match behavior.
- Conduct usability testing with representative users and record issues and outcomes.
- Confirm that a request is never presented as purchase approval solely because it was submitted or assessed for funding.

## 17. Project closure

Document completed scope, deliverables, test results, user feedback, known limitations, unresolved risks, training/hand-over, data ownership, and recommendations for future phases. Obtain supervisor/client acceptance as required by the course and organization.

## 18. User manual and technical manual

### User manual

Explain sign-in, role-specific navigation, code search and source/verification labels, submitting an advance request, following status, responding to review notes, and contacting Accounts for unverified codes. Include accessible annotated screenshots and common error recovery steps.

### Technical manual

Document architecture, setup/configuration, database schema and migrations, roles/permissions, API actions, authoritative code-data update/verification procedure, backups/restoration, deployment, logging, testing, and known limitations. Never include real credentials.

## 19. Final report assembly checklist

Use the course guideline and rubric as the authority for formatting and marking. Assemble the report with front matter and contents, introduction/acknowledgements, company and project overview, evidence-based problem and stakeholders, investigation instruments/findings, constraints, feasibility, proposal, benefits, functional/non-functional requirements, process models and website storyboard, ERD/data dictionary, hardware/software requirements, design and I/O, pseudocode/flowchart, testing, project closure, user manual, technical manual, references, and appendices.

## Current application baseline to verify with the team

- The application has a Chart of Accounts page with live text/code search and a request-form code suggestion field.
- The bundled lookup contains 1,002 unique economic-classification codes extracted from sections 11.3–11.11 and the accrual-accounting-only provisions on printed page 157 of the Ministry's November 2018 manual, with printed-page references and legacy codes where the manual provides them, plus 15 codes found in the supplied monthly cash-flow template. Template-sourced codes are labeled and must be confirmed by Accounts. It is not a complete 44-digit transaction code or confirmation that no later Ministry update applies.
- The request workflow already includes an “Early funding assessment” option for a date without a matching allocation. It records an estimated amount, purpose, item, and selected code and shows workflow status. It is not a full future-project planning form; it does not by itself guarantee funding or purchase approval.
- These baseline observations come from the current workspace code. Confirm the running deployment matches this checkout before reporting them as production behavior.
