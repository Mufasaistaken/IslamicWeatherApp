const test = require('node:test');
const assert = require('node:assert/strict');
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
  assert.equal((await ayah.json()).recitationUrl, 'https://cdn.islamic.network/quran/audio-surah/128/ar.alafasy/2.mp3');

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
