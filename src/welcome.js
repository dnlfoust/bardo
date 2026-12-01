// Welcome page: loops the theme song and provides a mute toggle.
(function () {
  'use strict';

  const music = document.getElementById('music');
  const soundBtn = document.getElementById('sound');
  music.volume = 0.5;

  let blocked = false; // true while the browser is holding back autoplay

  const updateButton = () => {
    if (music.muted) soundBtn.textContent = 'Sound off';
    else if (blocked) soundBtn.textContent = 'Tap for sound';
    else soundBtn.textContent = 'Sound on';
    soundBtn.setAttribute('aria-pressed', String(music.muted));
  };

  // Starts the song if it is not already playing and the visitor has not muted it.
  // Phones pause audio when the screen locks or the tab is hidden, and only allow
  // sound after a tap, so this runs on the first attempt and again on later taps,
  // key presses and returns to the page. It does nothing while the song is playing.
  const ensurePlaying = () => {
    if (music.muted || !music.paused) return;
    music.play().then(() => {
      blocked = false;
      updateButton();
    }).catch(() => {
      blocked = true;
      updateButton();
    });
  };

  ['pointerdown', 'touchend', 'keydown'].forEach((type) => {
    window.addEventListener(type, ensurePlaying);
  });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) ensurePlaying();
  });

  soundBtn.addEventListener('click', () => {
    music.muted = !music.muted;
    ensurePlaying();
    updateButton();
  });

  ensurePlaying();
  updateButton();
})();
