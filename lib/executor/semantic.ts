import { createHash } from "node:crypto";
import type {
  SemanticIndex,
  SemanticDocument,
} from "./vendor/application/ports/semantic-index";

// The default is explicitly token similarity, not a trained semantic model.
export function semanticIndex(): SemanticIndex {
  const caches = new Map<
    string,
    {
      paths: Map<string, { text: string; vector: number[] }>;
      model: string;
      dimensions: number;
    }
  >();
  const local = (text: string) => {
    const vector = Array<number>(512).fill(0);
    for (const word of text.toLowerCase().match(/[a-z0-9_]+/g) ?? []) {
      const hash = createHash("sha256").update(word).digest().readUInt32LE();
      vector[hash % 512] += 1;
    }
    return vector;
  };
  const endpoint = process.env.UPLINK_EMBEDDINGS_URL;
  const model = endpoint
    ? process.env.UPLINK_EMBEDDINGS_MODEL
    : "local-token-hash";
  async function embed(
    texts: string[],
    signal?: AbortSignal,
  ): Promise<number[][]> {
    if (!endpoint) return texts.map(local);
    if (!model)
      throw new Error("Set UPLINK_EMBEDDINGS_MODEL for semantic search");
    const response = await fetch(endpoint, {
      method: "POST",
      signal: signal ?? AbortSignal.timeout(30000),
      headers: {
        "content-type": "application/json",
        ...(process.env.UPLINK_EMBEDDINGS_KEY
          ? { authorization: `Bearer ${process.env.UPLINK_EMBEDDINGS_KEY}` }
          : {}),
      },
      body: JSON.stringify({ model, input: texts }),
    });
    if (!response.ok)
      throw new Error(`Embeddings endpoint returned HTTP ${response.status}`);
    const body = await response.json();
    const entries = body.data
      ?.slice()
      .sort((a: any, b: any) => a.index - b.index);
    if (!Array.isArray(entries) || entries.length !== texts.length)
      throw new Error("Embeddings endpoint returned the wrong vector count");
    const vectors = entries.map((entry: any) => entry.embedding);
    if (
      vectors.some(
        (v: any) =>
          !Array.isArray(v) ||
          !v.length ||
          v.some((n: any) => typeof n !== "number" || !Number.isFinite(n)),
      ) ||
      vectors.some((v: any) => v.length !== vectors[0].length)
    )
      throw new Error("Embeddings endpoint returned invalid vectors");
    return vectors;
  }
  return {
    async search(client, query, limit, documents: readonly SemanticDocument[]) {
      if (documents.length > 2000)
        throw new Error("Limit semantic search to 2000 documents");
      let cache = caches.get(client);
      if (!cache) {
        if (caches.size >= 100) caches.delete(caches.keys().next().value!);
        cache = {
          paths: new Map(),
          model: model ?? "unconfigured",
          dimensions: 0,
        };
        caches.set(client, cache);
      }
      const pending = documents.filter(
        (d) => cache!.paths.get(d.path)?.text !== d.text,
      );
      const vectors: number[][] = [];
      for (let i = 0; i < pending.length; i += 32)
        vectors.push(
          ...(await embed(pending.slice(i, i + 32).map((d) => d.text))),
        );
      pending.forEach((d, i) =>
        cache!.paths.set(d.path, { text: d.text, vector: vectors[i] }),
      );
      const live = new Set(documents.map((d) => d.path));
      for (const key of cache.paths.keys())
        if (!live.has(key)) cache.paths.delete(key);
      const [q] = await embed([query]);
      cache.dimensions = q.length;
      const norm = (v: number[]) =>
        Math.sqrt(v.reduce((sum, n) => sum + n * n, 0));
      return [...cache.paths]
        .map(([path, d]) => {
          if (q.length !== d.vector.length)
            throw new Error(
              "Embedding dimensions changed; clear the semantic index",
            );
          const scale = norm(q) * norm(d.vector);
          return {
            path,
            snippet: d.text.slice(0, 300),
            score: scale
              ? q.reduce((sum, n, i) => sum + n * d.vector[i], 0) / scale
              : 0,
          };
        })
        .sort((a, b) => b.score - a.score)
        .slice(0, Math.max(0, Math.min(100, limit)));
    },
    stats(client) {
      const cache = caches.get(client);
      return {
        indexed: !!cache?.paths.size,
        documentCount: cache?.paths.size ?? 0,
        model: cache?.model ?? model ?? null,
        dimensions: cache?.dimensions || null,
      };
    },
    clear(client) {
      caches.delete(client);
    },
  };
}
