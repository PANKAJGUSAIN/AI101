<img width="1792" height="1034" alt="image" src="https://github.com/user-attachments/assets/b75f39f8-71a4-47df-b040-2a81c3323a34" />
<img width="2048" height="1171" alt="image" src="https://github.com/user-attachments/assets/219b9458-e5bb-4615-9d3d-a778aff94a59" />



# Prompt Engineering Playground

A hands-on Generative AI learning project built as part of interview preparation. The goal is to understand how prompts are designed, structured, tested, and eventually sent to a Large Language Model (LLM), while applying familiar React and JavaScript skills.

## Project goal

Build a web application where a user can compose a prompt by specifying a task, context, constraints, and an output format. The user can choose a prompting technique, preview the assembled prompt, and copy it. The application sends prompts to Google Gemini through the backend API and displays the generated response.

## Learning objectives

- Understand prompt engineering through practical implementation.
- Practice zero-shot, one-shot, few-shot, and role-based prompting.
- Learn how task instructions, context, constraints, and output formats affect prompts.
- Build a reusable React UI with controlled components and state.
- Understand the frontend/backend boundary for LLM applications.
- Keep provider credentials on the server rather than exposing secrets in browser code.
- Later explore validation, error handling, structured output, and responsible AI safeguards.

## Planned features

1. Enter a task or instruction.
2. Add optional context.
3. Define constraints and the expected output format.
4. Select a prompting technique:
   - Zero-shot
   - One-shot
   - Few-shot
   - Role-based
5. Generate and preview the composed prompt.
6. Copy the prompt for reuse.
7. Submit the prompt to Google Gemini through the backend.
8. Display the model response and handle loading, validation, and errors.

## High-level architecture

```text
User
 |
 v
React frontend
 |  Collects task, context, constraints,
 |  technique, and displays the result
 v
Backend API (Node.js / Express)
 |  Validates input, applies server-side
 |  rules, and protects provider credentials
 v
LLM provider
 |  Generates a response
 v
Backend API
 |
 v
React frontend
```

The frontend will not contain a secret LLM provider API key. Requests to the provider will be made by the backend.

## Repository structure

```text
Prompt-Engineering-Playground/
├── README.md
├── frontend/
│   └── ...
└── backend/
    ├── package.json
    └── server.js
```

## Technology plan

| Layer | Planned technology | Responsibility |
|---|---|---|
| Frontend | React, JavaScript, CSS, Vite | Prompt form, technique selection, preview, response UI |
| Backend | Node.js, Express, TypeScript | API endpoint, validation, provider integration |
| AI | Google Gemini API | Generate responses from prompts |

## Getting started

### Backend

```sh
cd backend
cp .env.example .env
npm install
npm run dev
```

Set `GEMINI_API_KEY` in `backend/.env`; keep this file private. The server listens on port `5000` by default (or the port set in `PORT`).

- `GET http://localhost:5000/api/health` checks server health.
- `POST http://localhost:5000/api/generate` accepts:

```json
{ "prompt": "Explain prompt engineering in one sentence." }
```

and responds with:

```json
{ "response": "..." }
```
