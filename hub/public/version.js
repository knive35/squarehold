// Shows the current release number in the page footer.
fetch('/api/version').then((r) => r.json()).then(({ version }) => {
  document.getElementById('version').textContent = `Version ${version} · What's new`;
}).catch(() => {});
