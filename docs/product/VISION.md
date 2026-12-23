# PRAXIS — Product Vision

> **Status:** Foundation Phase — Strategic Product Definition. All capabilities described here are planned.

## 1. Mission Statement

Build a curriculum-aware, interactive computer science learning platform that turns passive university coursework into deep, transferable conceptual mastery and real debugging ability — starting with **UPES B.Tech CSE** and engineered to expand cleanly to other universities and programmes.

---

## 2. The Learning Problem

Engineering students commonly face a gap between what a syllabus lists and what real problem-solving demands:

- **Static courseware** (PDFs, slide decks, recorded lectures) explains finished answers without letting learners manipulate state, test hypotheses, or confront misconceptions.
- **Conventional LMS tools** optimize for administration — file distribution, attendance, due dates, and multiple-choice recall — rather than conceptual understanding.
- **Generic AI chatbots** optimize for fast answers, not durable learning. They lack institutional curriculum context, cannot guarantee runtime correctness against a course's scope, and make passive copying effortless.
- **Disconnected coding judges** grade pass/fail output without showing *why* a mental model failed, how state evolved step by step, or which prerequisite concept needs reinforcement.

The result is familiar: students pass exams or copy working code, yet struggle to predict execution behavior, debug unfamiliar failures, retain concepts weeks later, or transfer theory to engineering interviews and systems work.

---

## 3. Product Philosophy

1. **Curriculum First, Always Grounded:** Every lesson, simulation, exercise, and AI hint anchors to a versioned, verified curriculum unit, topic, and learning outcome.
2. **Predict → Inspect → Explain → Transfer:** Students form a prediction before running code or advancing a simulation, inspect real state changes, explain discrepancies, and then solve a varied problem.
3. **Truth Over Plausibility:** Deterministic compilers, execution traces, simulations, and test suites establish correctness. AI explains and scaffolds around verified facts — it never substitutes for ground truth.
4. **Mastery Over Activity:** Time spent, streak counters, and raw quiz scores are weak proxies. Progress reflects demonstrated understanding, delayed retention, and debugging competence.
5. **Respect Attention and Craft:** Calm, focused reading and developer-grade tooling beat cluttered gamification and decorative animations.
6. **Multi-University by Design, Focused in Execution:** Model institutions, programmes, and curriculum versions cleanly from the start, while proving depth on one programme before expanding broadly.

---

## 4. Student Experience

- See a coherent map of their actual degree/semester courses, topics, and prerequisites — not a flat list of PDFs.
- Learn inside a comfortable, distraction-free workspace combining concise explanations, interactive 2D/3D visualizations, and worked examples.
- Run and trace their own code safely inside **PRAXIS LIVE**, watching execution steps, variables, call stacks, and failures clearly.
- Practice intentionally with targeted checks, debugging exercises, and DSA/interview preparation linked back to foundational concepts.
- Receive Socratic, syllabus-scoped AI hints that nudge reasoning rather than dumping full solutions.
- Build an honest picture of what they have mastered, what is decaying, and what deserves review.

---

## 5. Faculty Experience

- View cohort and section mastery by topic and learning outcome rather than only aggregate exam marks.
- Spot common misconception patterns and stumbling blocks early enough to adjust instruction.
- Author, review, and publish assessments, rubrics, and hidden test cases aligned to course outcomes.
- Inspect curriculum versions and verify extracted syllabus mappings before students see them.
- Reduce repetitive grading and triage effort while preserving full instructor authority over evaluation and academic integrity.

---

## 6. How PRAXIS Differs

| Dimension | Conventional LMS | Generic AI Chatbot | PRAXIS (Target) |
|---|---|---|---|
| **Curriculum awareness** | Hosts uploaded files; weak concept graph | None / user must paste context | Versioned, provenance-tracked concept & outcome graph |
| **Execution & state truth** | External / none | Unverified text reasoning | Isolated **PRAXIS LIVE** runner with structured traces |
| **Visual mental models** | Static diagrams | Static text / occasional code | Interactive D3/SVG & selective Three.js simulations |
| **AI role** | Absent or bolted on | Direct answer generator | Grounded Socratic tutor constrained by syllabus & trace |
| **Evaluation metric** | Submission completion & grades | Conversation length | Prediction accuracy, delayed retention, debugging & transfer |
| **Institutional reuse** | Rigid per-course silos | Individual, unmanaged | Multi-university, multi-version curriculum foundation |

---

## 7. Long-Term Institutional Potential

If PRAXIS proves measurable learning gains in its initial UPES B.Tech CSE focus, the same architecture can support:

- Additional specializations and departments within an institution.
- Onboarding partner universities with their own versioned programmes, credit systems, and outcome frameworks.
- Cross-semester readiness diagnostics (e.g., identifying prerequisite gaps before an advanced course begins).
- Verified, privacy-preserving institutional analytics for curriculum quality reviews.

*(Assumption — unvalidated: institutional adoption, licensing, and LMS/SSO integration requirements will depend on pilot outcomes and formal stakeholder discussions.)*

---

## 8. How Learning Effectiveness Will Be Measured

PRAXIS intentionally avoids optimizing purely for vanity engagement metrics (clicks, minutes logged, or immediate quiz retries). Primary effectiveness signals will include:

1. **Learning transfer:** Performance on novel, structurally related problems not seen during initial study.
2. **Prediction accuracy:** How accurately learners predict code output, state transitions, or algorithm behavior *before* execution or stepping.
3. **Delayed retention:** Recall and application performance after meaningful time gaps (days/weeks), not only immediately after a lesson.
4. **Conceptual understanding:** Ability to identify invariants, explain *why* a step works, and distinguish similar concepts under varied contexts.
5. **Debugging ability:** Time and precision in locating, diagnosing, and fixing seeded or authentic defects using execution traces and reasoning.

Secondary operational metrics (reliability, execution latency, completion rates, accessibility compliance, and faculty triage time) support product health but never replace learning effectiveness.
