# Understanding LLMs and Transformer Architecture

## 1. What is an LLM?

**LLM stands for Large Language Model.**

An LLM is a deep learning model trained on a large amount of text data to understand and generate human-like language.

- It learns patterns, relationships, and structures in language during training.
- It generates responses by predicting the next token based on the tokens that came before it.
- It generates text autoregressively, meaning it predicts one token at a time and uses the generated token as part of the next input.

**Interview answer:**

"An LLM is a deep learning model trained on large amounts of text data. It learns language patterns and generates responses by predicting the next token based on the previous context."

## 2. What is a Transformer?

A Transformer is a neural network architecture introduced in the 2017 research paper *Attention Is All You Need*.

It is the foundational architecture behind many modern LLMs, including GPT-style models.

### Why do we use Transformers instead of RNNs?

Earlier architectures such as RNNs and LSTMs processed sequences sequentially.

They had some limitations:
- Sequential processing made parallel training difficult.
- Learning long-range dependencies could be challenging.
- Information from earlier tokens could become harder to preserve over long sequences.

Transformers address these limitations through **self-attention**.

- Tokens can directly attend to other relevant tokens.
- They can capture relationships across long sequences.
- Training can process multiple token positions in parallel (during training, with appropriate attention masking).

**Interview answer:**

"Transformers are preferred over traditional RNNs because self-attention allows tokens to capture relationships with other tokens directly. They also support parallel processing during training and handle long-range dependencies more effectively."

## 3. Tokenization

Tokenization is the process of converting input text into smaller units called tokens.

A token can be:
- A complete word.
- Part of a word.
- A punctuation mark.
- Another text unit.

Example:

Input: `I love Generative AI`

The tokenizer converts the text into tokens and maps each token to a numerical token ID.

**Important distinction:**
- Token: A unit of text.
- Token ID: The numerical identifier assigned to that token in the model's vocabulary.

## 4. Embeddings

An embedding is a numerical vector representing a token or piece of text.

Neural networks work with numerical representations rather than raw text.

In an LLM:
- Token IDs are mapped to vectors using a learned embedding matrix.
- These vectors represent tokens in a high-dimensional space.
- The model transforms these representations as information passes through its layers.

**Important distinction:**

- Token embeddings: Numerical representations of individual tokens inside an LLM.
- Text embeddings: Vector representations of text, often used for semantic search and RAG.

## 5. Positional Encoding / Positional Information

Self-attention alone does not inherently understand the order of tokens.

For example:

- "Dog bites man"
- "Man bites dog"

The same words in different orders can have different meanings.

Therefore, Transformers need positional information to understand token order.

Positional information is incorporated into token representations so that the model can distinguish where tokens occur in a sequence.

Common approaches include:
- Sinusoidal positional encoding.
- Learned positional embeddings.
- Rotary Positional Embeddings (RoPE).

**Interview answer:**

"Positional information helps Transformers understand the order of tokens because self-attention alone does not inherently encode sequence order."

## 6. Self-Attention Mechanism

Self-attention is the core mechanism that allows each token to look at other tokens in the input sequence and determine which ones are relevant to its representation.

For example:

"The animal was tired because it had been running."

Self-attention helps the model learn relationships between words such as "it" and "animal."

### Query, Key and Value (Q, K, V)

Self-attention uses three learned representations:

**Query (Q):**
- Represents what information a token is looking for.

**Key (K):**
- Represents what information a token offers for matching.

**Value (V):**
- Represents the actual information that can be aggregated.

The attention mechanism compares queries with keys to calculate attention scores.

The scores are scaled, passed through softmax, and used to calculate a weighted combination of values.

### Attention Formula

Attention(Q, K, V) = softmax(QKᵀ / √dₖ)V

Where:
- Q = Query matrix.
- K = Key matrix.
- V = Value matrix.
- dₖ = Dimension of the key vectors.

### Causal Masking

GPT-style models use causal (masked) self-attention.

This prevents a token from accessing future tokens during next-token prediction.

For example, when predicting the next token after "I love", the model cannot look at the actual future words in the training sequence.

**Interview answer:**

"Self-attention helps each token understand its relationship with other tokens. It uses Query, Key and Value representations to calculate attention scores and aggregate relevant information."

## 7. Multi-Head Attention

Multi-head attention means running multiple attention mechanisms in parallel.

Each attention head has its own learned Query, Key and Value projections.

Why do we need multiple heads?

- Different heads can learn different relationships between tokens.
- Multiple attention patterns can be captured simultaneously.
- This gives the model richer contextual representations.

For example, different heads might learn patterns related to grammatical relationships, word dependencies, or other contextual patterns. These roles are learned rather than manually assigned.

The outputs of the heads are combined and projected to produce the attention output.

**Interview answer:**

"Multi-head attention allows a Transformer to capture different types of relationships between tokens simultaneously by using multiple attention heads in parallel."

## 8. Feed-Forward Neural Network (FFN)

After the attention operation, the Transformer uses a Feed-Forward Neural Network.

The FFN processes each token's representation independently, applying learned transformations to it.

A typical FFN contains:
1. A linear transformation that expands the representation.
2. A non-linear activation function such as GELU or ReLU (modern variants may use SwiGLU).
3. Another linear transformation that projects the representation back to the model dimension.

**Why do we need FFN?**

Self-attention mixes information across token positions, while the FFN further transforms each token's representation.

**Interview answer:**

"The Feed-Forward Network applies learned transformations to each token representation independently. It adds non-linearity and helps the model learn richer features."

## 9. Residual Connections

A residual connection allows the original input to be added to the output of a neural network sub-layer.

Simplified formula:

Output = Input + F(Input)

Why do we use residual connections?

- They help preserve information.
- They improve gradient flow during backpropagation.
- They make deep neural networks easier to train.
- They help reduce optimization difficulties in deep architectures.

**Interview answer:**

"Residual connections add the input of a sub-layer to its output. They help preserve information and improve gradient flow, making deep Transformer networks easier to train."

## 10. Layer Normalization

Layer Normalization normalizes the activation values across the feature dimensions of each token representation.

It calculates the mean and variance of the features and applies normalization, followed by learnable scale and bias parameters.

Why do we use it?

- Helps keep activations numerically well-scaled.
- Improves training stability.
- Makes deep networks easier to optimize.

**Important distinction:**

Layer Normalization is not the same as stacking Transformer blocks.

- Layer Normalization helps stabilize activations.
- Stacking Transformer blocks increases the model's depth and representational capacity.

Layer Normalization is commonly used around attention and FFN sub-layers. The exact ordering varies between architectures. Pre-LayerNorm is common in modern GPT-style models.

**Interview answer:**

"Layer Normalization normalizes the feature values of each token representation. It helps stabilize training and makes deep Transformer architectures easier to optimize."

## 11. Why Do We Need Multiple Transformer Blocks?

A Transformer model contains multiple Transformer blocks stacked on top of one another.

Each block receives the output of the previous block and transforms it further.

For example:

- Block 1 receives the initial token representations.
- Block 2 receives Block 1's output.
- Block 3 receives Block 2's output.
- This continues until the final Transformer block.

Mathematically:

H1 = Block1(X)

H2 = Block2(H1)

H3 = Block3(H2)

Where X represents the initial input representations.

Why multiple blocks?

- They provide more depth.
- They allow the model to build increasingly rich contextual representations.
- They increase the model's capacity to learn complex patterns.

**Important:** We do not feed the original token embeddings independently into every block. Each block receives the previous block's output.

More blocks do not automatically guarantee better answers. Model quality also depends on training data, parameters, architecture, and training methods.

**Interview answer:**

"Multiple Transformer blocks allow the model to progressively refine token representations. Each block processes the output of the previous block, increasing the network's depth and capacity to learn complex contextual patterns."

## 12. Complete GPT-Style Transformer Flow

This is the complete high-level flow of how a GPT-style model processes input and generates text.

1. **Input text:** The user provides a prompt.
2. **Tokenization:** Text is converted into tokens.
3. **Token IDs:** Tokens are mapped to numerical IDs.
4. **Token embeddings:** Token IDs are mapped to numerical vectors.
5. **Positional information:** Position information is incorporated into the representations.
6. **Transformer blocks:** The representations pass through multiple stacked blocks.
7. **Self-attention:** Each token captures relevant relationships with other tokens.
8. **Feed-Forward Network:** Each token representation is further transformed.
9. **Residual connections and Layer Normalization:** Help preserve information and stabilize the network.
10. **Final output projection:** The final hidden representation is mapped to vocabulary-sized logits.
11. **Softmax:** Logits can be converted into probabilities over the vocabulary.
12. **Decoding:** A decoding strategy selects the next token.
13. **Autoregressive generation:** The generated token is appended to the sequence, and the model predicts the next token again.

This process continues until the model generates an end-of-sequence token or reaches a generation limit.

### Simplified Architecture Flow

Input Text → Tokenization → Token IDs → Token Embeddings + Positional Information → Transformer Blocks → Final Hidden Representations → Output Projection → Logits → Decoding → Next Token

## 13. Important Interview Questions

**Q1. Why are Transformers better suited to LLMs than RNNs?**

Because self-attention captures relationships across tokens directly and enables parallel processing during training.

**Q2. What is self-attention?**

It is a mechanism that allows each token to determine which other tokens are relevant to its representation.

**Q3. What are Query, Key and Value?**

Query represents what a token is looking for, Key represents what it offers for matching, and Value contains the information that gets aggregated.

**Q4. Why do we need positional encoding?**

Because self-attention alone does not inherently understand the order of tokens.

**Q5. Why do we need multi-head attention?**

To capture multiple attention patterns and relationships simultaneously.

**Q6. What is the purpose of the Feed-Forward Network?**

It transforms each token representation independently using learned linear and non-linear operations.

**Q7. Why do we use residual connections?**

To preserve information and improve gradient flow during training.

**Q8. What is Layer Normalization?**

It normalizes feature activations within each token representation to improve training stability.

**Q9. Why do we stack multiple Transformer blocks?**

To increase model depth and its capacity to learn complex contextual representations.

**Q10. How does GPT generate text?**

GPT predicts the next token based on the previous context, appends the selected token, and repeats the process autoregressively.

---

## 14. One-Minute Interview Explanation

"A Transformer is a neural network architecture that powers modern Large Language Models. Unlike traditional RNNs, which process sequences sequentially, Transformers use self-attention to understand relationships between tokens and support parallel processing during training.

First, the input text is tokenized and converted into token IDs. These IDs are mapped to embeddings, and positional information is incorporated so the model understands token order.

The representations then pass through multiple Transformer blocks. Each block contains self-attention and a Feed-Forward Network, supported by residual connections and Layer Normalization.

Self-attention uses Query, Key and Value representations to determine relationships between tokens. Multi-head attention allows the model to learn multiple attention patterns simultaneously.

The final Transformer output is projected into vocabulary-sized logits. A decoding strategy selects the next token, and the model repeats this process autoregressively until the response is complete."

## Key Takeaway

Remember these distinctions:

- **Tokenization:** Converts text into tokens and token IDs.
- **Embedding:** Converts token IDs into numerical vectors.
- **Positional information:** Helps the model understand token order.
- **Self-attention:** Captures relationships between tokens.
- **Multi-head attention:** Captures multiple attention patterns.
- **FFN:** Transforms each token representation independently.
- **Residual connection:** Preserves information and improves gradient flow.
- **Layer Normalization:** Stabilizes activations.
- **Multiple Transformer blocks:** Provide depth and representational capacity.
- **Output projection and decoding:** Enable next-token generation.
- **Autoregressive generation:** Repeats next-token prediction to generate a complete response.
