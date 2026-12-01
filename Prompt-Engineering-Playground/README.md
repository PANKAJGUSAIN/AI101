<img width="1792" height="1034" alt="image" src="https://github.com/user-attachments/assets/b75f39f8-71a4-47df-b040-2a81c3323a34" />


# Prompt Engineering Playground

A hands-on Generative AI learning project built as part of interview preparation. The goal is to understand how prompts are designed, structured, tested, and eventually sent to a Large Language Model (LLM), while applying familiar React and JavaScript skills.

## Project goal

Build a web application where a user can compose a prompt by specifying a task, context, constraints, and an output format. The user can choose a prompting technique, preview the assembled prompt, and copy it. In a later phase, the application will send prompts to an LLM through a backend API and display the generated response.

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
7. In a later phase, submit the prompt to an LLM through the backend.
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
│   └── .gitkeep
└── backend/
    └── .gitkeep
```

## Technology plan

| Layer | Planned technology | Responsibility |
|---|---|---|
| Frontend | React, JavaScript, CSS, Vite | Prompt form, technique selection, preview, response UI |
| Backend | Node.js, Express | API endpoint, validation, provider integration |
| AI | An LLM provider API (to be selected) | Generate responses from prompts |

## Development roadmap

### Phase 1 — Project foundation
- [x] Create project overview and frontend/backend folders.
- [ ] Initialize the React application in `frontend/`.
- [ ] Initialize the Node.js application in `backend/`.

### Phase 2 — Prompt builder UI
- [ ] Build the task and context inputs.
- [ ] Add constraints and output-format inputs.
- [ ] Add the prompting-technique selector.
- [ ] Generate, preview, and copy the composed prompt.

### Phase 3 — Backend API
- [ ] Create an API endpoint for prompt generation.
- [ ] Validate incoming requests.
- [ ] Configure provider credentials using environment variables.
- [ ] Integrate an LLM provider from the backend.

### Phase 4 — Full-stack integration
- [ ] Connect React to the backend API.
- [ ] Display generated responses.
- [ ] Add loading, error, and empty states.

### Phase 5 — Quality and safety
- [ ] Test different prompting techniques.
- [ ] Test missing context and unsupported questions.
- [ ] Validate structured outputs where used.
- [ ] Add appropriate input limits and safeguards.
- [ ] Document setup and usage.

## Current status

This is the initial project scaffold. The frontend and backend directories are placeholders; application code and LLM integration will be added incrementally as we work through the project.

## Getting started

The setup instructions will be added after the React and Node.js applications have been initialized in their respective directories.
