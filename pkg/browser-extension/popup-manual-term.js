(function () {
  function sourceUrl(value) {
    try {
      const url = new URL(value);
      return /^https?:$/.test(url.protocol) && !url.username && !url.password ? url.href : "";
    } catch { return ""; }
  }

  function mount(root, { pageUrl, lastFolder, submit, onSaved }) {
    const form = root.querySelector("form");
    const term = form.elements.namedItem("term");
    const aliases = form.elements.namedItem("aliases");
    const definition = form.elements.namedItem("definition");
    const destination = form.elements.namedItem("folder");
    const include = form.elements.namedItem("includeSource");
    const save = form.querySelector("button");
    const status = form.querySelector("[role=status]");
    const url = sourceUrl(pageUrl);
    include.checked = false;
    include.disabled = !url;
    let saving = false;
    let awaitingDictionary = false;
    root.addEventListener("toggle", () => { if (root.open) term.focus(); });

    function update(config) {
      include.closest("label").title = url || webT("noPageUrl");
      const previous = destination.value || lastFolder;
      const rows = Array.isArray(config?.collections) ? config.collections : (config?.dicts || []).map(folder => ({ name: folder, folder }));
      destination.textContent = "";
      const seen = new Set();
      for (const { folder, name } of rows) {
        if (!folder || seen.has(folder)) continue;
        seen.add(folder);
        const option = root.ownerDocument.createElement("option");
        option.value = folder;
        option.textContent = name || folder;
        destination.appendChild(option);
      }
      if (seen.has(previous)) destination.value = previous;
      destination.closest("label").hidden = seen.size < 2;
      save.disabled = saving || !destination.value;
      if (!seen.size && !saving) status.textContent = webT("noWritableDictionary");
      else if (awaitingDictionary && !saving) status.textContent = "";
      awaitingDictionary = !seen.size;
    }

    form.addEventListener("submit", async event => {
      event.preventDefault();
      const name = term.value.trim(), folder = destination.value;
      if (saving || !name || !folder) return;
      saving = save.disabled = true;
      status.textContent = webT("adding");
      try {
        const result = await submit({
          term: name, aliases: aliases.value, definition: definition.value, folder,
          sourceUrl: include.checked ? url : "",
        });
        if (!result?.ok) {
          status.textContent = result?.message || ({
            "bad-token": webT("checkToken"),
            "not-found": webT("updatePlugin"),
            "permission": webT("localPermission"),
            "request-timeout": webT("addTimeout"),
          })[result?.error] || webT("addFailed");
          return;
        }
        term.value = aliases.value = definition.value = "";
        include.checked = false;
        status.textContent = webT("addedToObsidian");
        onSaved(folder);
      } catch {
        status.textContent = webT("addFailed");
      } finally {
        saving = false;
        save.disabled = !destination.value;
      }
    });
    return { update, clearStatus: () => { status.textContent = ""; } };
  }
  globalThis.LexisPopupManualTerm = { mount };
})();
