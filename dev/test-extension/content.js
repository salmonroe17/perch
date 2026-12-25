chrome.runtime.sendMessage("hello").then((r) => { document.documentElement.dataset.extension = r; });
