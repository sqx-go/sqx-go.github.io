import { LitElement, css, html, nothing } from "/site/vendor/lit-core-3.2.1.min.js";
import { highlightLines, languageOfPath, linesOf } from "./source-highlight.js";

const LINE_ANCHOR_PATTERN = /^(?<path>.*?)(?::L(?<line>\d+))?$/;
const COPY_FEEDBACK_DURATION_MS = 1600;
const NARROW_LAYOUT_QUERY = "(max-width: 820px)";
const LOAD_STATE = { loading: "loading", ready: "ready", failed: "failed" };

class SqxCodeViewer extends LitElement {
  static properties = {
    bundle: { type: String },
    defaultFile: { type: String, attribute: "default-file" },
    projectName: { type: String, attribute: "project-name" },
    loadState: { state: true },
    files: { state: true },
    currentPath: { state: true },
    selectedLine: { state: true },
    filterQuery: { state: true },
    expandedFolders: { state: true },
    isSidebarOpen: { state: true },
    copyLabel: { state: true },
  };

  static styles = css`
    :host { display: block; height: 100%; min-height: 0; color: var(--color-text); font-family: var(--font-sans); }
    * { box-sizing: border-box; }
    .viewer { position: relative; display: grid; grid-template-columns: minmax(240px, 300px) minmax(0, 1fr); height: 100%; min-height: 0; }

    .sidebar { display: flex; flex-direction: column; min-height: 0; border-right: 1px solid var(--color-border); background: var(--color-surface); }
    .sidebar-head { padding: 18px 16px 14px; border-bottom: 1px solid var(--color-border); }
    h1 { margin: 0; font: 700 18px/1.3 var(--font-display); letter-spacing: -0.01em; }
    .summary { margin: 2px 0 12px; color: var(--color-text-muted); font-size: 13px; }
    .filter { width: 100%; padding: 7px 10px; border: 1px solid var(--color-border-strong); border-radius: 8px; background: var(--color-background); color: var(--color-text); font: 14px var(--font-sans); }
    .filter:focus-visible { outline: 2px solid var(--color-brand); outline-offset: 1px; }

    .tree-scroll { flex: 1; min-height: 0; overflow: auto; overscroll-behavior: contain; padding: 8px 0 24px; font: 13px/1.5 var(--font-mono); }
    ul { margin: 0; padding: 0; list-style: none; }
    .empty { margin: 12px 16px; color: var(--color-text-muted); font: 14px var(--font-sans); }
    .folder, .file { display: flex; align-items: center; gap: 4px; width: 100%; padding: 3px 12px 3px calc(12px + var(--depth, 0) * 14px); border: 0; background: none; color: var(--color-text); font: inherit; text-align: left; text-decoration: none; white-space: nowrap; cursor: pointer; }
    .folder::before, .file::before { content: ""; flex: none; width: 1em; color: var(--color-text-muted); text-align: center; }
    .folder::before { content: "▸"; transition: transform 0.12s ease; }
    .folder[aria-expanded="true"]::before { transform: rotate(90deg); }
    .folder { color: var(--color-text-muted); font-weight: 600; }
    .folder:hover, .file:hover { background: var(--color-surface-raised); color: var(--color-text); }
    .file[aria-current] { background: var(--color-brand-soft); color: var(--color-brand-strong); font-weight: 600; box-shadow: inset 3px 0 var(--color-brand); }

    .panel { display: flex; flex-direction: column; min-width: 0; min-height: 0; }
    .toolbar { display: flex; align-items: center; gap: 10px; padding: 8px 16px; border-bottom: 1px solid var(--color-ink-border); background: var(--color-ink-raised); color: var(--color-ink-muted); }
    .path { display: flex; flex: 1; min-width: 0; margin: 0; padding: 0; list-style: none; overflow-x: auto; scrollbar-width: none; font: 13px var(--font-mono); white-space: nowrap; }
    .path::-webkit-scrollbar { display: none; }
    .path li { margin: 0; }
    .path li + li::before { content: "/"; margin: 0 5px; opacity: 0.6; }
    .path li[aria-current] { color: var(--color-ink-text); font-weight: 700; }
    .meta { font: 12px var(--font-mono); white-space: nowrap; }
    .button { flex: none; padding: 4px 10px; border: 1px solid var(--color-ink-border); border-radius: 6px; background: var(--color-ink); color: var(--color-ink-text); font: 700 12px var(--font-mono); text-decoration: none; white-space: nowrap; cursor: pointer; }
    .button:hover { border-color: var(--color-brand); color: var(--color-brand); }
    .button:disabled { opacity: 0.5; cursor: default; }
    .sidebar-toggle { display: none; }

    .code-scroll { position: relative; flex: 1; min-height: 0; overflow: auto; overscroll-behavior: contain; background: var(--color-ink); color: var(--color-ink-text); }
    .code-scroll:focus-visible { outline: 2px solid var(--color-brand); outline-offset: -2px; }
    .code { display: block; width: max-content; min-width: 100%; margin: 0; padding: 12px 0 32px; font: 13px/1.65 var(--font-mono); tab-size: 4; }
    .row { display: flex; }
    .row.is-selected { background: rgb(234 88 12 / 0.18); }
    .line-number { position: sticky; left: 0; flex: none; width: 4.5em; padding: 0 14px 0 8px; border-right: 1px solid var(--color-ink-border); background: var(--color-ink); color: var(--color-ink-muted); text-align: right; text-decoration: none; user-select: none; }
    .line-number:hover { color: var(--color-brand); }
    .row.is-selected .line-number { color: var(--color-brand); font-weight: 700; box-shadow: inset 3px 0 var(--color-brand); }
    .line-text { padding: 0 32px 0 16px; white-space: pre; }
    .message { padding: 24px; color: var(--color-ink-muted); font: 15px var(--font-sans); }
    .message a { color: var(--color-brand); }

    .token-keyword { color: var(--color-token-keyword); font-weight: 500; }
    .token-builtin, .token-decorator, .token-version { color: var(--color-token-flag); }
    .token-function { color: var(--color-token-function); }
    .token-string { color: var(--color-token-string); }
    .token-number, .token-variable, .token-flag { color: var(--color-token-flag); }
    .token-comment { color: var(--color-token-comment); font-style: italic; }

    @media (max-width: 820px) {
      .viewer { grid-template-columns: minmax(0, 1fr); }
      .sidebar { position: absolute; inset: 0 auto 0 0; z-index: 20; width: min(86vw, 320px); visibility: hidden; transform: translateX(-100%); transition: transform 0.2s ease, visibility 0.2s; box-shadow: 0 12px 40px -12px rgb(0 0 0 / 0.5); }
      .viewer.is-sidebar-open .sidebar { visibility: visible; transform: none; }
      .sidebar-toggle { display: inline-flex; }
      .meta { display: none; }
      .toolbar { padding: 8px 12px; gap: 8px; }
    }

    @media (prefers-reduced-motion: reduce) {
      .sidebar, .folder::before { transition: none; }
    }
  `;

  constructor() {
    super();
    this.projectName = "sqx";
    this.loadState = LOAD_STATE.loading;
    this.files = [];
    this.filesByPath = new Map();
    this.highlightedLinesByPath = new Map();
    this.currentPath = null;
    this.selectedLine = null;
    this.filterQuery = "";
    this.expandedFolders = new Set();
    this.isSidebarOpen = false;
    this.copyLabel = "Copy";
    this.shouldRevealPosition = false;
    this.pageTitle = document.title;
    this.handleHashChange = () => this.showRequestedLocation();
    this.handleKeyDown = (event) => {
      if (event.key === "Escape" && this.isSidebarOpen) this.isSidebarOpen = false;
    };
  }

  connectedCallback() {
    super.connectedCallback();
    window.addEventListener("hashchange", this.handleHashChange);
    document.addEventListener("keydown", this.handleKeyDown);
    this.loadBundle();
  }

  disconnectedCallback() {
    window.removeEventListener("hashchange", this.handleHashChange);
    document.removeEventListener("keydown", this.handleKeyDown);
    super.disconnectedCallback();
  }

  async loadBundle() {
    try {
      const response = await fetch(this.bundle);
      if (!response.ok) throw new Error(`Loading ${this.bundle} failed with ${response.status}`);
      const { browseUrl, files } = await response.json();
      this.browseUrl = browseUrl;
      this.files = files;
      this.filesByPath = new Map(files.map((file) => [file.path, file]));
      this.tree = buildTree(files);
      this.expandedFolders = new Set([...this.tree.folders.values()].map((folder) => folder.path));
      this.loadState = LOAD_STATE.ready;
      this.showRequestedLocation();
    } catch {
      this.loadState = LOAD_STATE.failed;
    }
  }

  showRequestedLocation() {
    if (this.loadState !== LOAD_STATE.ready) return;
    const { path, line } = parseLocationHash(location.hash);
    this.currentPath = path || this.fallbackPath();
    this.selectedLine = line;
    this.expandedFolders = withAncestorsOf(this.currentPath, this.expandedFolders);
    this.isSidebarOpen = false;
    this.shouldRevealPosition = true;
    const fileName = this.currentPath.split("/").pop();
    document.title = this.filesByPath.has(this.currentPath) ? `${fileName} · ${this.pageTitle}` : this.pageTitle;
  }

  fallbackPath() {
    return this.filesByPath.has(this.defaultFile) ? this.defaultFile : this.files[0]?.path ?? "";
  }

  highlightedLinesOf(file) {
    if (!this.highlightedLinesByPath.has(file.path)) {
      this.highlightedLinesByPath.set(file.path, highlightLines(linesOf(file.content).join("\n"), languageOfPath(file.path)));
    }
    return this.highlightedLinesByPath.get(file.path);
  }

  updated() {
    if (!this.shouldRevealPosition || this.loadState !== LOAD_STATE.ready) return;
    this.shouldRevealPosition = false;
    this.revealSelectedLine();
    this.revealCurrentFileInTree();
  }

  revealSelectedLine() {
    const scroller = this.renderRoot.querySelector(".code-scroll");
    const selectedRow = this.renderRoot.querySelector(".row.is-selected");
    if (!scroller) return;
    if (!selectedRow) {
      scroller.scrollTo(0, 0);
      return;
    }
    scroller.scrollTop = selectedRow.offsetTop - scroller.clientHeight / 2;
  }

  revealCurrentFileInTree() {
    const link = this.renderRoot.querySelector(".file[aria-current]");
    const scroller = this.renderRoot.querySelector(".tree-scroll");
    if (!link || !scroller) return;
    const linkBox = link.getBoundingClientRect();
    const scrollerBox = scroller.getBoundingClientRect();
    if (linkBox.top < scrollerBox.top) scroller.scrollTop -= scrollerBox.top - linkBox.top;
    else if (linkBox.bottom > scrollerBox.bottom) scroller.scrollTop += linkBox.bottom - scrollerBox.bottom;
  }

  toggleFolder(folderPath) {
    const expanded = new Set(this.expandedFolders);
    if (expanded.has(folderPath)) expanded.delete(folderPath);
    else expanded.add(folderPath);
    this.expandedFolders = expanded;
  }

  toggleSidebar() {
    const shouldOpen = !this.isSidebarOpen && window.matchMedia(NARROW_LAYOUT_QUERY).matches;
    this.isSidebarOpen = shouldOpen;
    if (shouldOpen) this.updateComplete.then(() => this.renderRoot.querySelector(".filter")?.focus());
  }

  async copyCurrentFile() {
    const file = this.filesByPath.get(this.currentPath);
    if (!file) return;
    try {
      await navigator.clipboard.writeText(file.content);
      this.copyLabel = "Copied";
    } catch {
      this.copyLabel = "Copy failed";
    }
    setTimeout(() => { this.copyLabel = "Copy"; }, COPY_FEEDBACK_DURATION_MS);
  }

  render() {
    return html`
      <div class="viewer ${this.isSidebarOpen ? "is-sidebar-open" : ""}">
        ${this.renderSidebar()}
        <section class="panel" aria-label="File contents">
          ${this.renderToolbar()}
          <div class="code-scroll" tabindex="0" aria-label="Source code">${this.renderCode()}</div>
        </section>
      </div>
    `;
  }

  renderSidebar() {
    const query = this.filterQuery.trim().toLowerCase();
    const treeItems = this.tree ? renderFolderChildren(this.tree, 0, this.treeContext(query)) : [];
    const hasMatches = treeItems.some((item) => item !== nothing);
    return html`
      <aside class="sidebar" id="sidebar" aria-label="${this.projectName} files">
        <div class="sidebar-head">
          <h1>${this.projectName} source</h1>
          <p class="summary" aria-live="polite">${this.summaryText()}</p>
          <input class="filter" type="search" placeholder="Filter files" autocomplete="off" spellcheck="false"
            aria-label="Filter files by name or path" .value=${this.filterQuery}
            @input=${(event) => { this.filterQuery = event.target.value; }}>
        </div>
        <nav class="tree-scroll" aria-label="Folders and files">
          <ul>${treeItems}</ul>
          ${this.loadState === LOAD_STATE.ready && !hasMatches ? html`<p class="empty">No file matches that filter.</p>` : nothing}
        </nav>
      </aside>
    `;
  }

  treeContext(query) {
    return {
      query,
      currentPath: this.currentPath,
      expandedFolders: this.expandedFolders,
      onToggleFolder: (folderPath) => this.toggleFolder(folderPath),
    };
  }

  summaryText() {
    if (this.loadState === LOAD_STATE.loading) return "Loading files…";
    if (this.loadState === LOAD_STATE.failed) return "The files could not be loaded.";
    const lineCount = this.files.reduce((total, file) => total + linesOf(file.content).length, 0);
    return `${this.files.length} files · ${lineCount.toLocaleString()} lines`;
  }

  renderToolbar() {
    const file = this.filesByPath.get(this.currentPath);
    const segments = file ? file.path.split("/") : [];
    const lineCount = file ? linesOf(file.content).length : 0;
    const githubUrl = file && this.browseUrl ? `${this.browseUrl}${encodeURI(file.path)}${this.selectedLine ? `#L${this.selectedLine}` : ""}` : null;
    return html`
      <div class="toolbar">
        <button class="button sidebar-toggle" type="button" aria-controls="sidebar"
          aria-expanded=${String(this.isSidebarOpen)} @click=${() => this.toggleSidebar()}>Files</button>
        <ol class="path" aria-label="File path">
          ${segments.map((segment, index) => html`<li aria-current=${index === segments.length - 1 ? "page" : nothing}>${segment}</li>`)}
        </ol>
        ${file ? html`<span class="meta">${lineCount} ${lineCount === 1 ? "line" : "lines"}</span>` : nothing}
        <button class="button" type="button" ?disabled=${!file} @click=${() => this.copyCurrentFile()}>${this.copyLabel}</button>
        ${githubUrl ? html`<a class="button" href=${githubUrl} rel="noopener">GitHub</a>` : nothing}
      </div>
    `;
  }

  renderCode() {
    if (this.loadState === LOAD_STATE.loading) return html`<p class="message">Loading the source…</p>`;
    if (this.loadState === LOAD_STATE.failed) {
      return html`<p class="message">The source files could not be loaded. Reload the page to try again.</p>`;
    }
    const file = this.filesByPath.get(this.currentPath);
    if (!file) {
      return html`<p class="message">There is no file called <code>${this.currentPath}</code> in ${this.projectName}.
        Pick one from the list.</p>`;
    }
    const encodedPath = encodeURI(file.path);
    return html`<code class="code">${this.highlightedLinesOf(file).map((tokens, index) =>
      renderLine(tokens, index + 1, encodedPath, index + 1 === this.selectedLine))}</code>`;
  }
}

function renderLine(tokens, lineNumber, encodedPath, isSelected) {
  return html`<div class="row ${isSelected ? "is-selected" : ""}"><a class="line-number" href="#${encodedPath}:L${lineNumber}"
    aria-label="Link to line ${lineNumber}">${lineNumber}</a><span class="line-text">${tokens.map(renderToken)}${tokens.length === 0 ? "​" : ""}</span></div>`;
}

function renderToken({ kind, text }) {
  return kind ? html`<span class="token-${kind}">${text}</span>` : text;
}

function renderFolderChildren(folder, depth, context) {
  const subfolders = [...folder.folders.values()]
    .map(mergeSingleChildFolders)
    .sort((first, second) => first.name.localeCompare(second.name));
  const files = [...folder.files].sort((first, second) => first.name.localeCompare(second.name));
  return [
    ...subfolders.map((subfolder) => renderFolder(subfolder, depth, context)),
    ...files.map((file) => renderFile(file, depth, context)),
  ];
}

function renderFolder(folder, depth, context) {
  const children = renderFolderChildren(folder, depth + 1, context);
  const isFiltering = context.query !== "";
  if (isFiltering && children.every((child) => child === nothing)) return nothing;
  const isExpanded = isFiltering || context.expandedFolders.has(folder.path);
  return html`
    <li>
      <button class="folder" type="button" style="--depth: ${depth}" title=${folder.path}
        aria-expanded=${String(isExpanded)} @click=${() => context.onToggleFolder(folder.path)}>${folder.name}</button>
      ${isExpanded ? html`<ul>${children}</ul>` : nothing}
    </li>
  `;
}

function renderFile(file, depth, context) {
  if (context.query && !file.path.toLowerCase().includes(context.query)) return nothing;
  return html`
    <li>
      <a class="file" href="#${encodeURI(file.path)}" style="--depth: ${depth}" title=${file.path}
        aria-current=${file.path === context.currentPath ? "page" : nothing}>${file.name}</a>
    </li>
  `;
}

function buildTree(files) {
  const root = createFolder("", "");
  for (const file of files) {
    const segments = file.path.split("/");
    const fileName = segments.pop();
    let folder = root;
    for (const segment of segments) {
      const folderPath = folder.path ? `${folder.path}/${segment}` : segment;
      if (!folder.folders.has(segment)) folder.folders.set(segment, createFolder(segment, folderPath));
      folder = folder.folders.get(segment);
    }
    folder.files.push({ name: fileName, path: file.path });
  }
  return root;
}

function createFolder(name, path) {
  return { name, path, folders: new Map(), files: [] };
}

function mergeSingleChildFolders(folder) {
  let merged = folder;
  while (merged.files.length === 0 && merged.folders.size === 1) {
    const [onlyChild] = merged.folders.values();
    merged = { ...onlyChild, name: `${merged.name}/${onlyChild.name}` };
  }
  return merged;
}

function parseLocationHash(hash) {
  const { path, line } = decodeURIComponent(hash.slice(1)).match(LINE_ANCHOR_PATTERN).groups;
  return { path, line: line ? Number(line) : null };
}

function withAncestorsOf(path, expandedFolders) {
  const expanded = new Set(expandedFolders);
  const segments = path.split("/").slice(0, -1);
  segments.forEach((_segment, index) => expanded.add(segments.slice(0, index + 1).join("/")));
  return expanded;
}

customElements.define("sqx-code-viewer", SqxCodeViewer);
