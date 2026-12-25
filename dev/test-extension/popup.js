chrome.tabs.query({ active: true, currentWindow: true }).then(([t]) => { document.getElementById("tab").textContent = t.url; });
