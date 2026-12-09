// Load the external player only after an explicit visitor action.
(() => {
  const button = document.getElementById('play-trailer');
  if (!button) return;
  button.addEventListener('click', () => {
    const frame = document.createElement('iframe');
    frame.src = 'https://www.youtube-nocookie.com/embed/hnV8d7WoIqQ?autoplay=1';
    frame.title = 'Pulse GT | Official Trailer';
    frame.width = '1920';
    frame.height = '1080';
    frame.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
    frame.allowFullscreen = true;
    frame.referrerPolicy = 'strict-origin-when-cross-origin';
    document.getElementById('trailer-player').replaceChildren(frame);
    frame.focus();
  });
})();
