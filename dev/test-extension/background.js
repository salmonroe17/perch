browser.commands.onCommand.addListener(() => {}); // stops here if `browser` is incomplete
chrome.runtime.onMessage.addListener((m, s, reply) => { chrome.storage.local.set({ seen: m }).then(() => chrome.storage.local.get("seen")).then((v) => reply(v.seen + "!")); return true; });
