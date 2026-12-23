if (window.top !== window.self) {
  document.body.replaceChildren();
} else {
  const retryBtn = document.getElementById('retryBtn');
  if (retryBtn) retryBtn.addEventListener('click', () => location.reload());
}
