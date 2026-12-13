const FALLBACK_PATH = "/this-page";

showRequestedPath();

function showRequestedPath() {
  const requestedPath = readRequestedPath();
  for (const pathElement of document.querySelectorAll("[data-requested-path]")) {
    pathElement.textContent = requestedPath;
  }
}

function readRequestedPath() {
  try {
    return decodeURIComponent(location.pathname) || FALLBACK_PATH;
  } catch {
    return location.pathname || FALLBACK_PATH;
  }
}
