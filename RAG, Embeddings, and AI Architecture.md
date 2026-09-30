# Day 3 --- RAG, Embeddings, and AI Architecture

These notes summarize what we learned on Day 3 of the Generative AI
interview-preparation roadmap. The examples use our planned **GitHub
Repository Chatbot** project.

## 1. What is RAG?

**RAG (Retrieval-Augmented Generation)** is a technique in which an
application retrieves relevant information from an external knowledge
source and provides that information to an LLM as context when
generating an answer.

Instead of relying only on the model's pre-trained knowledge, the
application retrieves relevant content---such as documentation or source
code---and asks the model to answer using that content.

### Why do we need RAG?

-   An LLM may not know about private, newly updated, or
    project-specific information.
-   An LLM can produce hallucinations when it lacks reliable context.
-   RAG lets an application use external data without retraining or
    fine-tuning the LLM.
-   The retrieved content can be included in the prompt so the answer is
    grounded in the available information.

**Important:** RAG does not train the LLM. It retrieves relevant
information and supplies it to the model at inference time.

## 2. What are embeddings?

An **embedding** is a numerical vector that represents the semantic
meaning of text.

For example, these questions have similar meanings:

-   "How do I reset my password?"
-   "I need help with a password reset."

An embedding model can convert them into vectors that are close to each
other in vector space, even though the wording is different.

Embeddings make semantic search possible: searching by meaning rather
than only matching exact keywords.

### Token IDs vs. embeddings

Tokenization and embeddings are related, but they are not the same
thing.

1.  A tokenizer splits text into tokens. A token may be a word, part of
    a word, punctuation, or another token unit.
2.  Each token is mapped to a token ID, which is a discrete integer
    identifying an entry in the model's vocabulary.
3.  A model's embedding table maps token IDs to dense numerical vectors.

Token IDs are identifiers; they are not semantic vectors and should not
be compared directly to search for meaning.

### Token embeddings vs. text embeddings for RAG

It is useful to distinguish two concepts:

-   **Token embeddings:** Internal representations used by a language
    model as part of processing tokenized input. Transformer layers then
    process these representations using mechanisms such as
    self-attention.
-   **Text embeddings:** Vectors produced by an embedding model for a
    sentence, passage, or document. In a RAG application, these vectors
    are stored and compared to find semantically relevant content.

For RAG, we generally embed the user's question and the document chunks,
then compare those vectors.

## 3. Chunking

Documents and source files can be too large to embed or retrieve as one
piece. **Chunking** means splitting content into smaller, meaningful
sections before generating embeddings.

Each chunk is embedded and stored separately, along with its original
text and metadata.

### Why chunk?

-   A very large chunk may contain unrelated information, making
    retrieval less precise.
-   A very small chunk may lose important context.
-   Smaller, meaningful chunks make it easier to retrieve only the
    relevant parts of a document or codebase.

### Common chunking strategies

**Fixed-size chunking:** Split content into chunks of a configured size,
such as a chosen number of tokens or words.

**Structure-based chunking:** Split using the document's natural
structure, such as headings, paragraphs, functions, or classes.

**Semantic chunking:** Split where the topic or meaning changes, rather
than relying only on a fixed length.

**Chunk overlap:** Include a small portion of the previous chunk at the
beginning of the next chunk. This helps preserve context when an
important sentence or idea crosses a chunk boundary.

For a code repository, structure-aware chunking is useful. For example,
keeping a function or class together is often more meaningful than
splitting the file at an arbitrary character count.

## 4. Vector databases

A **vector database** stores embeddings and supports similarity search
over those vectors.

A RAG application commonly stores:

-   The embedding vector.
-   The original text or code chunk.
-   Metadata, such as file path, repository, language, and line range.
-   A unique ID for the stored record.

When a user asks a question, the application creates an embedding for
that question and searches the vector database for similar stored
vectors.

### ChromaDB vs. MongoDB

For our learning project, we selected **ChromaDB** because it is
designed for storing embeddings and performing vector similarity search,
making it a straightforward choice for a small RAG application.

MongoDB is a general-purpose NoSQL database. MongoDB Atlas also supports
vector search, so it can be used in RAG systems too.

A balanced interview answer:

> I would choose based on the application's existing infrastructure and
> requirements. ChromaDB is convenient for a focused vector-search or
> learning project. If an application already uses MongoDB Atlas and
> wants to keep operational data and vector search within the same
> platform, MongoDB Atlas Vector Search may be a good option.

## 5. Cosine similarity

**Cosine similarity** measures how similar two vectors are by comparing
the angle between them.

Its formula is:

`cosine_similarity(A, B) = (A · B) / (||A|| × ||B||)`

For normalized interpretations, the score ranges from -1 to +1:

-   Close to +1: vectors point in a similar direction.
-   Around 0: vectors are approximately perpendicular.
-   Close to -1: vectors point in opposite directions.

In embedding search, a higher cosine similarity generally indicates
greater semantic similarity.

**Important:** A cosine similarity score is not automatically a
percentage of relevance. A score such as `0.92` does not mean the result
is 92% relevant.

A vector database may return a distance rather than a similarity score.
For cosine distance, a common relationship is:

`cosine_distance = 1 - cosine_similarity`

The distance metric must be configured and interpreted correctly. Do not
assume every vector database or collection uses cosine similarity by
default.

## 6. Top-K retrieval

**Top-K** specifies how many of the nearest matching chunks the vector
database should return for a query.

For example, if `k = 5`, the search returns the five nearest matching
chunks according to the configured distance metric.

Top-K is independent of the similarity metric:

-   The metric determines how closeness is measured.
-   Top-K determines how many results are selected.

### Choosing K

-   If K is too small, useful context may be missed.
-   If K is too large, irrelevant content may be included, increasing
    noise, prompt size, and cost.

Some systems retrieve a larger candidate set and then use reranking to
select a smaller, more relevant set. The right values depend on the data
and should be evaluated rather than chosen using a universal rule.

A similarity threshold can also be used to filter weak matches, but it
should be calibrated against the application's data and evaluation
results.

## 7. Reranking

Vector search is useful for finding candidate chunks quickly. However,
the nearest vector results are not always the most useful results for
the exact question.

**Reranking** is a second-stage process that evaluates the retrieved
candidates against the user's query and reorders them by relevance.

A common approach is:

1.  Use embedding similarity search to retrieve candidate chunks.
2.  Pass the query and candidate chunks to a reranker.
3.  The reranker scores how relevant each chunk is to the query.
4.  Sort the chunks by reranker score.
5.  Send the best chunks to the LLM as context.

A cross-encoder is one example of a model that can score a query and
document together. Reranking can improve relevance, but it adds
processing time and cost.

## 8. How RAG handles information across multiple files

In a codebase, a feature may be implemented across multiple files.

For example:

-   `src/components/Login.tsx` may contain the login UI.
-   `src/services/authService.ts` may contain the authentication API
    call.
-   `server/routes/auth.ts` may define the backend route.

If the user asks, "How does login work?", retrieval may return relevant
chunks from several of these files. The application sends those chunks
together with the question to the LLM, allowing it to explain the flow
across files.

However, the LLM can only reason over the context it receives and its
existing model knowledge. If an important file or chunk is not
retrieved, the answer may be incomplete.

A codebase assistant can improve this by retrieving related chunks,
expanding context to nearby code, and preserving metadata such as file
paths and line ranges.

## 9. End-to-end RAG architecture

A RAG system has two main phases: **indexing** and
**retrieval/generation**.

### Phase A: Indexing

This phase prepares the repository for search.

1.  **Fetch repository:** Read the repository files, for example through
    the GitHub API.
2.  **Parse and filter:** Identify supported files and exclude
    irrelevant content such as generated files, binaries, and dependency
    folders.
3.  **Chunk:** Split source code and documentation into meaningful
    sections.
4.  **Generate embeddings:** Use an embedding model to convert each
    chunk into a vector.
5.  **Store:** Save vectors, original chunks, and metadata in a vector
    database such as ChromaDB.

### Phase B: Retrieval and generation

This phase runs whenever a user asks a question.

1.  **Receive question:** The user asks something about the repository.
2.  **Embed query:** Convert the question into an embedding using the
    embedding model.
3.  **Retrieve:** Search the vector database for the Top-K similar
    chunks.
4.  **Rerank (optional):** Reorder candidates and select the most
    relevant chunks.
5.  **Build prompt:** Combine the user's question with the retrieved
    code/documentation context and instructions.
6.  **Generate answer:** Send the prompt to the LLM, such as Gemini.
7.  **Show sources:** Display the answer with references to the relevant
    repository files and, where available, line ranges.

### Architecture diagram

``` text
                 INDEXING PHASE
                 --------------

GitHub Repository
        |
        v
 Fetch and Parse Files
        |
        v
 Filter and Chunk Code
        |
        v
  Embedding Model
        |
        v
    ChromaDB
 (vectors + chunks + metadata)


             QUERY / GENERATION PHASE
             ------------------------

User Question
      |
      v
 Embedding Model
      |
      v
 ChromaDB Vector Search
      |
      v
 Top-K Candidate Chunks
      |
      v
 Reranking (optional)
      |
      v
 Build Prompt with Retrieved Context
      |
      v
       Gemini
      |
      v
 Answer + Source File References
```

## 10. Day 3 project: GitHub Repository Chatbot

We decided to build a **GitHub Repository Chatbot** as a practical
application of the RAG concepts.

### What the application will do

A user provides a GitHub repository URL. The application indexes the
repository and allows the user to ask questions about its codebase.

Example questions:

-   What does this project do?
-   Explain the folder structure.
-   How does authentication work?
-   How does the frontend communicate with the backend?
-   Where is the API configuration defined?
-   Explain the flow between these two files.

### Planned technology choices

-   **Frontend:** React + TypeScript.
-   **Backend:** Node.js + Express + TypeScript.
-   **LLM:** Gemini.
-   **Vector database:** ChromaDB.
-   **Embedding model:** A suitable text/code embedding model, to be
    selected during implementation.
-   **Repository source:** GitHub API.

### Important product features

-   Enter a GitHub repository URL and load the repository.
-   Display repository information and indexing status.
-   Show a browsable, collapsible folder/file tree.
-   Open and read file contents in a code viewer with syntax
    highlighting and line numbers.
-   Ask questions about the repository in a chat interface.
-   Display answers with relevant source-file references.
-   Clicking a source reference should open the corresponding file in
    the Code Explorer.

The initial version is intended to read, search, and explain repository
code. It will not execute or modify repository files.

## 11. Interview-ready summary

**What is RAG?**

> RAG stands for Retrieval-Augmented Generation. It retrieves relevant
> information from an external knowledge source and provides it as
> context to an LLM so that the model can generate a more grounded
> answer. It does not require retraining the LLM.

**Why do we use embeddings?**

> Embeddings represent text as numerical vectors that capture semantic
> meaning. We can compare these vectors to find content that is similar
> in meaning, even when the exact words differ.

**Why do we need chunking?**

> Large documents are split into smaller meaningful chunks so that
> retrieval can find focused and relevant pieces of information. Chunk
> size and overlap need to preserve enough context without adding
> unnecessary noise.

**What does a vector database do?**

> A vector database stores embeddings and supports similarity search. In
> a RAG system, we store document or code chunk embeddings and retrieve
> the chunks closest to the user's query embedding.

**What are cosine similarity and Top-K?**

> Cosine similarity is one way to measure how close two vectors are in
> direction. Top-K specifies how many of the nearest results to
> retrieve. The similarity metric ranks results, while K controls the
> number returned.

**Why reranking?**

> Initial vector retrieval quickly finds candidate chunks, but they may
> not all be relevant to the exact question. A reranker scores the
> candidates against the query and reorders them so the most relevant
> context can be sent to the LLM.

**Does RAG train the LLM?**

> No. RAG retrieves external information and adds it to the prompt at
> inference time. It does not update the model's weights.

**Why ChromaDB instead of MongoDB?**

> ChromaDB is purpose-built for vector storage and similarity search,
> which makes it convenient for a focused RAG project. MongoDB Atlas
> also supports vector search, so the choice depends on the existing
> stack and operational requirements.

------------------------------------------------------------------------

## Day 3 completion checklist

-   [x] Understand RAG and why it is used.
-   [x] Understand embeddings.
-   [x] Understand token IDs vs. token embeddings vs. text embeddings.
-   [x] Understand chunking strategies and overlap.
-   [x] Understand vector databases and the ChromaDB vs. MongoDB
    trade-off.
-   [x] Understand cosine similarity.
-   [x] Understand Top-K retrieval.
-   [x] Understand reranking.
-   [x] Understand retrieval across multiple code files.
-   [x] Understand the end-to-end RAG indexing and query flow.
-   [x] Choose the GitHub Repository Chatbot as the practical project.

**Day 3 status: Completed --- RAG, embeddings, vector search, and
architecture fundamentals.**
