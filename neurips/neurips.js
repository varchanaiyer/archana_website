(function () {
  const API = (location.hostname === 'localhost' && new URLSearchParams(location.search).get('api'))
    || 'https://neurips.178-105-222-101.sslip.io';

  const MEAL_TEXT = {
    coffee: 'A quick coffee between sessions.',
    lunch: 'Lunch near the venue.',
    dinner: 'Dinner after the day wraps up.',
  };

  const $ = (id) => document.getElementById(id);
  const state = { config: null, slots: [], meal: null, slot: null, restaurant: null };

  const fmtDay = (iso) => new Date(iso + 'T12:00:00').toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });

  function el(tag, attrs, ...kids) {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (k === 'onclick') n.addEventListener('click', v);
      else if (v !== null && v !== undefined) n.setAttribute(k, v);
    }
    for (const k of kids) n.append(k);
    return n;
  }

  function press(container, btn) {
    container.querySelectorAll('[aria-pressed]').forEach((b) => b.setAttribute('aria-pressed', 'false'));
    btn.setAttribute('aria-pressed', 'true');
  }

  function show(id, on) { $(id).hidden = !on; }

  function renderMeals() {
    const box = $('meals');
    box.replaceChildren();
    for (const [id, meal] of Object.entries(state.config.meals)) {
      const count = state.slots.filter((s) => s.meal === id).length;
      const btn = el('button', { type: 'button', class: `nb-card nb-meal-${id}`, 'aria-pressed': String(state.meal === id) },
        el('strong', {}, meal.label),
        el('span', {}, `${MEAL_TEXT[id] || ''} About ${meal.minutes} minutes. ${count ? '' : 'Fully booked.'}`));
      if (!count) btn.disabled = true;
      btn.addEventListener('click', () => {
        state.meal = id; state.slot = null; state.restaurant = null;
        press(box, btn); renderDays();
        show('step-time', true); show('step-place', false); show('step-you', false);
        $('step-time').scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
      box.append(btn);
    }
  }

  const toMin = (hhmm) => { const [h, m] = hhmm.split(':').map(Number); return h * 60 + m; };
  const toHHMM = (n) => `${String(Math.floor(n / 60)).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}`;

  // times a meal would normally run on a day window, used to draw a taken day
  function gridTimes(win, meal) {
    const out = [];
    const last = toMin(meal.latest_start), end = toMin(win.end);
    for (let t = Math.max(toMin(win.start), toMin(meal.earliest)); t <= last && t + meal.minutes <= end; t += 30) out.push(toHHMM(t));
    return out;
  }

  function renderDays() {
    const box = $('days');
    box.replaceChildren();
    const taken = (state.config.unavailable_days || []).map((d) => ({ ...d, taken: true }));
    const days = [...state.config.days, ...taken].sort((a, b) => a.date.localeCompare(b.date));
    for (const day of days) {
      const chips = el('div', { class: 'nb-chips' });
      if (day.taken) {
        const times = gridTimes(day, state.config.meals[state.meal]);
        for (const t of times) {
          chips.append(el('span', { class: 'nb-chip nb-chip--taken', 'aria-label': `${t} taken` }, t));
        }
        box.append(el('div', { class: 'nb-day nb-day--taken' },
          el('h3', {}, fmtDay(day.date), el('span', { class: 'nb-badge' }, 'Fully booked')), chips));
        continue;
      }
      const slots = state.slots.filter((s) => s.meal === state.meal && s.date === day.date);
      for (const s of slots) {
        const chip = el('button', { type: 'button', class: 'nb-chip', 'aria-pressed': 'false' }, s.start);
        chip.addEventListener('click', () => {
          state.slot = s; state.restaurant = null;
          box.querySelectorAll('button.nb-chip').forEach((c) => c.setAttribute('aria-pressed', 'false'));
          chip.setAttribute('aria-pressed', 'true');
          renderPlaces(); show('step-place', true); show('step-you', false);
          $('step-place').scrollIntoView({ behavior: 'smooth', block: 'start' });
        });
        chips.append(chip);
      }
      if (!slots.length) chips.append(el('span', { class: 'nb-none' }, 'No times left for this on this day.'));
      box.append(el('div', { class: 'nb-day' }, el('h3', {}, fmtDay(day.date)), chips));
    }
  }

  function renderPlaces() {
    const box = $('places');
    box.replaceChildren();
    const byId = Object.fromEntries(state.config.restaurants.map((r) => [r.id, r]));
    for (const id of state.slot.restaurants) {
      const r = byId[id];
      const btn = el('button', { type: 'button', class: 'nb-card', 'aria-pressed': 'false' },
        el('strong', {}, r.name),
        el('span', {}, r.blurb || ''),
        el('small', {}, [r.address, r.walk].filter(Boolean).join(' · ')));
      btn.addEventListener('click', () => {
        state.restaurant = r; press(box, btn); renderSummary();
        show('step-you', true);
        $('step-you').scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
      box.append(btn);
    }
  }

  function renderSummary() {
    const meal = state.config.meals[state.meal].label;
    $('summary').textContent = `${meal} on ${fmtDay(state.slot.date)}, ${state.slot.start} to ${state.slot.end}, at ${state.restaurant.name} (${state.restaurant.address}).`;
  }

  async function load() {
    try {
      const [config, slots] = await Promise.all([
        fetch(API + '/api/config').then((r) => r.json()),
        fetch(API + '/api/slots').then((r) => r.json()),
      ]);
      state.config = config; state.slots = slots.slots;
      $('status').textContent = state.slots.length ? '' : 'All my time at NeurIPS is booked. Email me and I will try to fit you in.';
      renderMeals();
      if (state.meal) renderDays();
    } catch (e) {
      $('status').textContent = 'Could not load available times. Please refresh, or email varchanaiyer139@gmail.com.';
    }
  }

  $('form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const f = new FormData(ev.target);
    const name = (f.get('name') || '').trim();
    const email = (f.get('email') || '').trim();
    if (name.length < 2) { $('error').textContent = 'Please add your name.'; return; }
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { $('error').textContent = 'Please add a valid email so I can send the invite.'; return; }
    $('error').textContent = '';
    $('submit').disabled = true; $('submit').textContent = 'Booking...';
    try {
      const res = await fetch(API + '/api/book', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name, email, org: f.get('org') || '', topic: f.get('topic') || '',
          party: Number(f.get('party') || 2), website: f.get('website') || '',
          date: state.slot.date, meal: state.meal, start: state.slot.start, restaurant: state.restaurant.id,
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        $('error').textContent = body.detail && typeof body.detail === 'string' ? body.detail : 'Something went wrong. Please try again.';
        if (res.status === 409) await load();
        return;
      }
      $('done-text').textContent = `${state.config.meals[state.meal].label} with Archana on ${fmtDay(state.slot.date)} at ${state.slot.start}, ${state.restaurant.name}, ${state.restaurant.address}.`;
      ['step-meal', 'step-time', 'step-place', 'step-you'].forEach((id) => show(id, false));
      show('done', true); window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (e) {
      $('error').textContent = 'Could not reach the booking server. Please try again in a minute.';
    } finally {
      $('submit').disabled = false; $('submit').textContent = 'Book it';
    }
  });

  $('again').addEventListener('click', () => {
    Object.assign(state, { meal: null, slot: null, restaurant: null });
    $('form').reset(); show('done', false); show('step-meal', true);
    load();
  });

  const nav = document.querySelector('.navbar');
  window.addEventListener('scroll', () => nav.classList.toggle('scrolled', window.scrollY > 20));

  load();
})();
