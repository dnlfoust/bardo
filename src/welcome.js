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

  const playMusic = () => {
    if (music.muted) return;
    music.play().then(() => {
      blocked = false;
      updateButton();
    }).catch(() => {});
  };

  // Browsers only allow sound after the visitor interacts with the page.
  // If autoplay is blocked, start the song on the first click, tap or key press.
  const waitForGesture = () => {
    blocked = true;
    updateButton();
    const go = () => {
      window.removeEventListener('pointerdown', go);
      window.removeEventListener('keydown', go);
      playMusic();
    };
    window.addEventListener('pointerdown', go);
    window.addEventListener('keydown', go);
  };

  music.play().then(() => {
    updateButton();
  }).catch(waitForGesture);

  soundBtn.addEventListener('click', () => {
    music.muted = !music.muted;
    playMusic();
    updateButton();
  });

  updateButton();
})();
