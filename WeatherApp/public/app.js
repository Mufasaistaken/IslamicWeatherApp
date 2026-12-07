const weatherLocation = document.getElementById('weather-location');
const tempValue = document.getElementById('temp-value');
const feelsLike = document.getElementById('feels-like');
const condition = document.getElementById('condition');
const humidity = document.getElementById('humidity');
const wind = document.getElementById('wind');
const weatherUpdated = document.getElementById('weather-updated');
const weatherNext = document.getElementById('weather-next');
const ayahAr = document.getElementById('ayah-ar');
const ayahEn = document.getElementById('ayah-en');
const ayahRef = document.getElementById('ayah-ref');
const ayahLoading = document.getElementById('ayah-loading');
const audioControls = document.getElementById('audio-controls');
const audioToggle = document.getElementById('ayah-audio-toggle');
const audioStatus = document.getElementById('ayah-audio-status');
const audioElement = document.getElementById('ayah-audio');
const locationForm = document.getElementById('location-form');
const locationInput = document.getElementById('location-input');

let weatherTimer;
let ayahTimer;
let recitationUrl;
let hasAyah = false;
let currentLocation = '';
let weatherRequest;

const MS_IN_MIN = 60 * 1000;
const MINUTES_IN_DAY = 24 * 60;

const titleCase = (text) => text.replace(/\b\w/g, (match) => match.toUpperCase());

const formatTimestamp = (timestamp) => {
  if (!timestamp) return '';
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
};

const describeDuration = (timestamp) => {
  if (!timestamp) return '';
  const diff = timestamp - Date.now();
  if (diff <= 0) return 'Updating shortly';
  const minutes = Math.round(diff / MS_IN_MIN);
  if (minutes < 60) return `Refreshes in ~${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const remainder = minutes % 60;
  if (remainder === 0) {
    return `Refreshes in ~${hours} hr`;
  }
  return `Refreshes in ~${hours} hr ${remainder} min`;
};

const scheduleRefresh = (timerRef, callback, timestamp, fallbackMinutes) => {
  if (timerRef) {
    clearTimeout(timerRef);
  }
  const fallback = fallbackMinutes * MS_IN_MIN;
  let delay = fallback;
  if (timestamp) {
    const target = Math.max(0, timestamp - Date.now());
    delay = Math.max(MS_IN_MIN, target + 30 * 1000);
  }
  return setTimeout(callback, delay);
};

async function fetchWeather(query) {
  if (weatherRequest && weatherRequest.controller) weatherRequest.controller.abort();
  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  const request = { controller };
  weatherRequest = request;
  clearTimeout(weatherTimer);
  if ((query || '') !== currentLocation) {
    weatherLocation.textContent = query || '—';
    tempValue.textContent = '--';
    feelsLike.textContent = 'Feels like --°F';
    condition.textContent = 'Loading conditions…';
    humidity.textContent = '--%';
    wind.textContent = '-- mph';
    weatherUpdated.textContent = '';
    weatherNext.textContent = '';
  }
  currentLocation = query || '';
  try {
    const params = query ? `?q=${encodeURIComponent(query)}` : '';
    const response = await fetch(`/api/weather${params}`, controller ? { signal: controller.signal } : undefined);

    if (!response.ok) {
      throw new Error('Weather fetch failed');
    }

    const data = await response.json();
    if (weatherRequest !== request) return;
    weatherLocation.textContent = data.location || 'Unknown location';
    tempValue.textContent = Number.isFinite(data.temperature) ? data.temperature : '--';
    feelsLike.textContent = Number.isFinite(data.feelsLike)
      ? `Feels like ${data.feelsLike}°F`
      : 'Feels like --°F';
    condition.textContent = data.conditions ? titleCase(data.conditions) : 'No conditions available';
    humidity.textContent = data.humidity != null ? `${data.humidity}%` : '--%';
    wind.textContent = data.windSpeed != null ? `${Math.round(data.windSpeed)} mph` : '-- mph';

    weatherUpdated.textContent = data.updatedAt
      ? `Updated: ${formatTimestamp(data.updatedAt)}`
      : '';
    weatherNext.textContent = describeDuration(data.nextUpdate);

    weatherTimer = scheduleRefresh(
      weatherTimer,
      () => fetchWeather(currentLocation || undefined),
      data.nextUpdate,
      65
    );
  } catch (error) {
    if (weatherRequest !== request) return;
    console.error(error);
    condition.textContent = 'Weather took a rain check. Try again soon!';
    weatherTimer = scheduleRefresh(weatherTimer, () => fetchWeather(currentLocation || undefined), null, 2);
  }
}

function syncAudioControls() {
  const playing = !audioElement.paused;
  audioControls.hidden = !recitationUrl && !playing;
  audioToggle.disabled = audioControls.hidden;
  audioToggle.textContent = playing ? 'Pause recitation' : 'Play surah recitation';
}

async function fetchAyah() {
  if (!hasAyah) ayahLoading.hidden = false;

  try {
    const response = await fetch('/api/ayah');
    if (!response.ok) {
      throw new Error('Ayah fetch failed');
    }

    const data = await response.json();
    if (!data.arabic || !data.english || !data.reference) {
      throw new Error('Incomplete ayah payload');
    }

    ayahAr.textContent = data.arabic;
    ayahEn.textContent = data.english;
    ayahRef.textContent = data.reference;
    hasAyah = true;
    recitationUrl = data.recitationUrl;
    if (audioElement.paused) audioStatus.textContent = '';
    syncAudioControls();

    ayahTimer = scheduleRefresh(ayahTimer, fetchAyah, data.nextUpdate, MINUTES_IN_DAY);
  } catch (error) {
    console.error(error);
    if (!hasAyah) {
      ayahEn.textContent = 'Today’s ayah is temporarily unavailable. The dashboard will retry automatically.';
    }
    ayahTimer = scheduleRefresh(ayahTimer, fetchAyah, null, 2);
  } finally {
    ayahLoading.hidden = true;
  }
}

locationForm.addEventListener('submit', (event) => {
  event.preventDefault();
  const rawValue = locationInput.value;
  const value = rawValue.normalize('NFKC').trim().replace(/\s+/g, ' ');
  if (value.length > 80) {
    locationInput.setCustomValidity('Location must be 80 characters or fewer.');
    locationInput.reportValidity();
    return;
  }
  if (/[\u0000-\u001F\u007F]/.test(rawValue) || /[^\p{L}\p{N}\s,.\-'()]/u.test(value)) {
    locationInput.setCustomValidity('Use only letters, numbers, spaces, commas, periods, apostrophes, hyphens, and parentheses.');
    locationInput.reportValidity();
    return;
  }
  locationInput.setCustomValidity('');
  fetchWeather(value || undefined);
});

locationInput.addEventListener('input', () => locationInput.setCustomValidity(''));

const arrowDirections = { ArrowUp: -1, ArrowLeft: -1, ArrowDown: 1, ArrowRight: 1 };
const remoteArrowCodes = { 37: 'ArrowLeft', 38: 'ArrowUp', 39: 'ArrowRight', 40: 'ArrowDown' };

document.addEventListener('keydown', (event) => {
  if (event.defaultPrevented || event.isComposing || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;

  const key = arrowDirections[event.key] ? event.key : remoteArrowCodes[event.keyCode];
  const direction = arrowDirections[key];
  if (!direction) return;

  const active = document.activeElement;
  if (active === locationInput && (key === 'ArrowLeft' || key === 'ArrowRight')) {
    const caret = key === 'ArrowLeft' ? 0 : locationInput.value.length;
    if (locationInput.selectionStart !== caret || locationInput.selectionEnd !== caret) return;
  }

  const controls = Array.from(document.querySelectorAll('[data-remote-control]'))
    .filter((control) => !control.disabled && control.getClientRects().length);
  const index = controls.indexOf(active);
  const next = index === -1 ? controls[direction === 1 ? 0 : controls.length - 1] : controls[index + direction];
  if (!next) return;

  event.preventDefault();
  next.focus();
});

audioToggle.addEventListener('click', async () => {
  audioStatus.textContent = '';
  if (!audioElement.paused) {
    audioElement.pause();
    return;
  }

  if (!recitationUrl) return;
  if (audioElement.getAttribute('src') !== recitationUrl || audioElement.error) {
    audioElement.src = recitationUrl;
  }
  try {
    await audioElement.play();
  } catch (error) {
    if (error.name !== 'AbortError') {
      audioStatus.textContent = 'Could not play the recitation. Try again.';
    }
    syncAudioControls();
  }
});

audioElement.addEventListener('play', syncAudioControls);
audioElement.addEventListener('pause', syncAudioControls);
audioElement.addEventListener('ended', syncAudioControls);
audioElement.addEventListener('error', () => {
  syncAudioControls();
  audioStatus.textContent = 'Audio failed to load. Try again later.';
});

fetchWeather();
fetchAyah();
