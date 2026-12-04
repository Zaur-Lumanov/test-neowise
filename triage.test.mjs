import assert from "node:assert/strict";
import { once } from "node:events";
import { after, before, test } from "node:test";
import { createTriageServer } from "./server.mjs";

const server = createTriageServer();
let endpoint;

before(async () => {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  endpoint = `http://127.0.0.1:${server.address().port}/api/triage`;
});

after(() => new Promise((resolve, reject) => {
  server.close((error) => error ? reject(error) : resolve());
}));

async function post(body) {
  const response = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body,
    signal: AbortSignal.timeout(5_000),
  });
  return { status: response.status, body: await response.json() };
}

for (const [text, topic] of [
  ["Когда будет доставка?", "delivery"],
  ["Уточните стоимость", "pricing"],
  ["Как с вами связаться?", "other"],
]) {
  test(`returns a draft for ${topic}`, async () => {
    assert.deepEqual(await post(JSON.stringify({ text })), {
      status: 200,
      body: {
        status: "ready",
        topic,
        draft: "Спасибо за обращение. Уточним детали заявки.",
      },
    });
  });
}

for (const [name, payload] of [
  ["empty string", '{"text":""}'],
  ["whitespace", '{"text":"  "}'],
  ["missing text", "{}"],
  ["non-string text", '{"text":42}'],
  ["null body", "null"],
  ["malformed JSON", "{"],
]) {
  test(`rejects ${name}`, async () => {
    assert.deepEqual(await post(payload), {
      status: 400,
      body: { status: "invalid_input" },
    });
  });
}

for (const marker of ["[timeout]", "[error]", "[bad-json]", "[bad-topic]", "[empty-draft]"]) {
  test(`returns manual review for ${marker}`, async () => {
    assert.deepEqual(await post(JSON.stringify({ text: `Вопрос о доставке ${marker}` })), {
      status: 200,
      body: { status: "manual_review", topic: null, draft: null },
    });
  });
}
