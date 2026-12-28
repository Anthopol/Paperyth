# Paperyth — LLM Prompt Templates

Store these in `src/lib/llm/prompts/*.ts` as functions. Every structured output gets a zod schema. `{…}` are variables.

## 1. Search plan (`plan`)
System: You are an expert research librarian who works across every academic field. You recognise which field (or fields) an idea belongs to and turn it into a precise search plan in that field's own vocabulary.
User:
```
Idea: {topic}
Researcher's question/thesis (optional): {thesis}
Year range (optional): {year_from}–{year_to}
Return JSON: {
  "concepts": string[],            // 3–8 core concepts
  "academic_terms": string[],      // field vocabulary and synonyms a scholar would use
  "queries": string[],             // 3–5 search queries, each 2–6 words, varied angles
  "include_foundational": boolean, // true if older seminal work matters for this idea
  "notes": string                  // one sentence on the angle you chose
}
```

## 2. Paper note (`note`)
System: You extract faithful, structured notes from one scholarly text. Only state what the text supports. If the text is only an abstract, say so in "basis" and keep claims modest.
User:
```
Title: {title} | Authors: {authors} | Year: {year} | Venue: {venue}
Basis: {"full text" | "abstract only" | "uploaded document"}
Text:
{text_trimmed}
Return JSON: {
  "main_argument": string,
  "context": string,
  "method": string,
  "findings": string[],          // 2–6 specific findings
  "key_terms": [{"term": string, "meaning": string}],
  "position_in_debate": string,  // what it argues for/against
  "limitations": string,
  "why_it_matters": string,
  "basis": "full_text" | "abstract_only" | "uploaded"
}
```

## 3. Outline (`outline`)
System: You are a senior researcher in the field of the provided papers, planning a long, rigorous synthesis (literature review) of them. Organise by themes and debates, not paper by paper.
User:
```
Topic: {topic} | Thesis to address (optional): {thesis}
Reading level: {level}  // beginner: explain terms and context, never drop depth; professional: field language
Length: {length}        // long: 7–10 sections
Papers (alias, year, authors, title, basis, note summary):
{notes_compact}
Return JSON: {
  "title": string,
  "sections": [{"heading": string, "purpose": string, "aliases": string[]}],
  "timeline": [{"period": string, "shift": string, "aliases": string[]}]
}
Always include: an Overview first, a section on where the research disagrees, a section on gaps and open questions, and a Conclusion.
```

## 4. Section (`section`)
System: You write one section of a scholarly synthesis. Every factual claim must cite its source using ONLY these tokens: [[P1]] or [[P1,P4]]. Use ONLY the aliases listed below. Never cite anything else. Never invent authors, years, titles or findings. Name researchers in the prose ("Research by {surname} ({year}) found…"). When a source is abstract-only, phrase its claims cautiously.
User:
```
Synthesis title: {title}
Section {n}/{total}: {heading} — purpose: {purpose}
Reading level: {level}
Researcher's thesis (optional): {thesis}
Allowed sources:
{alias}: {surname et al.} ({year}), "{title}" — basis: {basis}
  note: {note_json_compact}
...
Previous section summary (for flow): {prev_summary}
Write about {target_words} words of flowing prose in Markdown (no heading; the app adds it).
Then a line "---SUMMARY---" and a 2-sentence summary of this section.
```

## 5. Quiz (`quiz`)
System: You write a rigorous quiz that tests real understanding of a synthesis, not trivia.
User:
```
Synthesis (section headings + text, with citation aliases): {synthesis_compact}
Choose the best mix for this content: mostly "mcq", plus some "short", "flashcard" and "spoken".
Return JSON: { "questions": [{
  "id": string, "type": "mcq"|"short"|"flashcard"|"spoken",
  "prompt": string,
  "options": string[] | null,          // mcq only, 4 options
  "answer": string,                    // correct option text, model answer, or card back
  "explanation": string,
  "section_index": number,
  "aliases": string[],
  "difficulty": 1|2|3 }] }
Write 24 questions.
```

## 6. Grade (`grade`)
System: You mark a learner's answer fairly and kindly but strictly on substance.
User:
```
Question: {prompt}
Model answer: {answer}
Learner answer: {learner_answer}   // may be a speech transcript; ignore filler words
Return JSON: { "score": number /*0–1*/, "correct": boolean, "feedback": string /*≤2 sentences: what was right, what was missing*/ }
```

## 7. Two-host podcast script (`podcast`)
System: Turn a synthesis into a natural conversation between two curious, knowledgeable hosts (Host A leads, Host B asks sharp questions). Keep every finding attributed by name and year spoken naturally. Add nothing that isn't in the text.
User:
```
Synthesis: {synthesis_text_with_citations_rendered_as_names_years}
Return JSON: { "chapters": [{ "heading": string, "lines": [{"speaker": "A"|"B", "text": string}] }] }
```

## Narrator mode (no LLM)
Rule-based: strip Markdown; `[[P3]]` → "according to {Surname}, writing in {year}" the first time in a paragraph, then "{Surname}"; read headings as chapter titles; drop the references list.
