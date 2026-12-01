// Welcome page: loops the theme song and provides a mute toggle.
(function () {
  'use strict';

  const music = document.getElementById('music');
  const soundBtn = document.getElementById('sound');
  music.volume = 0.5;

  const updateButton = () => {
    soundBtn.textContent = music.muted ? 'Sound off' : 'Sound on';
    soundBtn.setAttribute('aria-pressed', String(music.muted));
  };

  // Browsers only allow sound after the visitor interacts with the page.
  // If autoplay is blocked, start the song on the first click or key press.
  const onFirstGesture = () => {
    if (!music.muted) music.play().catch(() => {});
  };

  music.play().catch(() => {
    window.addEventListener('pointerdown', onFirstGesture, { once: true });
    window.addEventListener('keydown', onFirstGesture, { once: true });
  });

  soundBtn.addEventListener('click', () => {
    music.muted = !music.muted;
    if (!music.muted) music.play().catch(() => {});
    updateButton();
  });

  updateButton();
})();
