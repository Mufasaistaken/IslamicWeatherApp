const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { once } = require('node:events');
const { OpenAI } = require('openai');

process.env.OPENAI_API_KEY = 'weather-app-test-key';
process.env.TRUST_PROXY = 'loopback';
const { app } = require('../src/server');

const weather = {
  location: 'Arlington',
  temperature: 60,
  feelsLike: 57,
  conditions: 'partly cloudy',
  humidity: 65,
  windSpeed: 9
};

test('validates provider output, coalesces requests, and bounds provider traffic', { timeout: 15_000 }, async (t) => {
  let releaseProvider;
  let fourCallsStarted;
  const gate = new Promise((resolve) => { releaseProvider = resolve; });
  const fourStarted = new Promise((resolve) => { fourCallsStarted = resolve; });
  let heldCalls = 0;
  const create = t.mock.method(OpenAI.Responses.prototype, 'create', async (options) => {
    assert.equal(options.store, false);
    if (!options.instructions) {
      assert.match(options.input, /steadfast in their deen and remember Allah/);
      assert.match(options.input, /complete, exact Arabic/);
      return { output_text: JSON.stringify({ arabic: 'مثال', english: 'Example', reference: 'Surah 2:255' }) };
    }

    const { location } = JSON.parse(options.input);
    if (location === 'Invalid response') {
      return { output_text: JSON.stringify({ ...weather, humidity: 101 }) };
    }
    if (location.startsWith('Held')) {
      heldCalls += 1;
      if (heldCalls === 4) fourCallsStarted();
      await gate;
    }
    return { output_text: JSON.stringify(weather) };
  });

  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => {
    releaseProvider();
    return new Promise((resolve) => server.close(resolve));
  });
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const requestWeather = (location, client) => fetch(`${baseUrl}/api/weather?q=${encodeURIComponent(location)}`, {
    headers: { 'X-Forwarded-For': `192.0.2.${client}` },
    signal: AbortSignal.timeout(5000)
  });

  const invalid = await requestWeather('Invalid response', 1);
  assert.equal(invalid.status, 502);
  assert.deepEqual(await invalid.json(), { error: 'Unable to fetch the requested insight right now.' });

  const pending = [1, 2, 3, 4].map((n) => requestWeather(`Held ${n}`, n));
  const duplicate = requestWeather('Held 1', 1);
  await Promise.race([fourStarted, Promise.all(pending)]);
  const busy = await requestWeather('New location', 5);
  assert.equal(busy.status, 503);
  assert.equal(busy.headers.get('retry-after'), '2');
  await busy.json();

  releaseProvider();
  for (const response of await Promise.all([...pending, duplicate])) {
    assert.equal(response.status, 200);
    assert.equal((await response.json()).temperature, 60);
  }
  assert.equal(create.mock.callCount(), 5);

  for (let n = 0; n < 6; n += 1) {
    const response = await requestWeather(`Client one city ${n}`, 1);
    assert.equal(response.status, 200);
    await response.json();
  }
  const limitedClient = await requestWeather('Client one overflow', 1);
  assert.equal(limitedClient.status, 503);
  await limitedClient.json();

  const ayah = await fetch(`${baseUrl}/api/ayah`, { headers: { 'X-Forwarded-For': '192.0.2.2' } });
  assert.equal(ayah.status, 200);
  const snapshot = await ayah.json();
  assert.equal(snapshot.recitationUrl, 'https://cdn.islamic.network/quran/audio-surah/128/ar.alafasy/2.mp3');
  assert.equal(snapshot.nextUpdate - snapshot.updatedAt, 24 * 60 * 60 * 1000);

  for (let n = 0; n < 8; n += 1) {
    const response = await requestWeather(`New city ${n}`, 6);
    assert.equal(response.status, 200);
    await response.json();
  }
  const limitedGlobally = await requestWeather('Global overflow', 7);
  assert.equal(limitedGlobally.status, 503);
  assert.ok(Number(limitedGlobally.headers.get('retry-after')) > 0);
  await limitedGlobally.json();

  const cached = await requestWeather('Held 1', 1);
  assert.equal(cached.status, 200);
  assert.equal((await cached.json()).location, 'Arlington');
  assert.equal(create.mock.callCount(), 20);
});

test('reports upstream quota and overload without exposing provider messages', { timeout: 10_000 }, async (t) => {
  const sensitiveMessage = 'private provider response details';
  const provider = http.createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const request = JSON.parse(Buffer.concat(chunks));
    const isWeather = Boolean(request.instructions);
    const code = isWeather ? 'insufficient_quota' : 'server_is_overloaded';
    res.writeHead(isWeather ? 429 : 503, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: { code, message: sensitiveMessage } }));
  });
  provider.listen(0, '127.0.0.1');
  await once(provider, 'listening');
  t.after(() => new Promise((resolve) => provider.close(resolve)));

  const baseURL = process.env.OPENAI_BASE_URL;
  process.env.OPENAI_BASE_URL = `http://127.0.0.1:${provider.address().port}/v1`;
  const serverPath = require.resolve('../src/server');
  delete require.cache[serverPath];
  const { app: probeApp } = require(serverPath);
  if (baseURL === undefined) delete process.env.OPENAI_BASE_URL;
  else process.env.OPENAI_BASE_URL = baseURL;

  const log = t.mock.method(console, 'error', () => {});
  const server = probeApp.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const url = `http://127.0.0.1:${server.address().port}`;

  for (const endpoint of ['/api/weather', '/api/ayah']) {
    const response = await fetch(url + endpoint);
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), { error: 'Insight service is busy right now.' });
  }
  assert.deepEqual(log.mock.calls.map(({ arguments: [message] }) => message), [
    'Weather request failed: OpenAI HTTP 429 (insufficient_quota)',
    'Ayah request failed: OpenAI HTTP 503 (server_is_overloaded)'
  ]);
});
