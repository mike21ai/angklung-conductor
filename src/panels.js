// Messages, side panels, full screen, and hiding the buttons while nobody uses them.
import { $, app, state } from './state.js';

const PANELS = { settings: 'settingsButton', signs: 'signsButton', songs: 'songsButton' };
let messageTimer = 0;
let idleTimer = 0;

export const isCameraOn = () => app.classList.contains('camera-on');
export const isPanelOpen = (name) => app.classList.contains('show-' + name);
export const isAnyPanelOpen = () => Object.keys(PANELS).some(isPanelOpen);

export function notify(text, duration = 4000) {
  $('message').textContent = text;
  clearTimeout(messageTimer);
  messageTimer = setTimeout(() => ($('message').textContent = ''), duration);
}

function showPanel(name) {
  for (const [panel, button] of Object.entries(PANELS)) {
    app.classList.toggle('show-' + panel, panel === name);
    $(button).ariaPressed = panel === name;
  }
}

export const closePanels = () => showPanel(null);

export function togglePanel(name) {
  showPanel(isPanelOpen(name) ? null : name);
  wakeControls();
}

function hideControls() {
  const busy = !isCameraOn() || state.training || isAnyPanelOpen() || $('toolbar').matches(':hover');
  if (busy) return;
  if ($('toolbar').contains(document.activeElement)) document.activeElement.blur();
  app.classList.add('idle');
}

export function wakeControls() {
  app.classList.remove('idle');
  clearTimeout(idleTimer);
  idleTimer = setTimeout(hideControls, 2500);
}

export function toggleFullscreen() {
  if (document.fullscreenElement) return document.exitFullscreen();
  return document.documentElement
    .requestFullscreen()
    .catch(() => notify('This browser does not allow full screen here'));
}

export function initPanels() {
  for (const [panel, button] of Object.entries(PANELS)) $(button).onclick = () => togglePanel(panel);
  for (const event of ['pointermove', 'pointerdown', 'keydown']) addEventListener(event, wakeControls);

  $('fullscreen').hidden = !document.fullscreenEnabled;
  $('fullscreen').onclick = toggleFullscreen;
  document.addEventListener('fullscreenchange', () => {
    $('fullscreen').textContent = document.fullscreenElement ? 'Exit full screen' : 'Full screen';
  });
}
