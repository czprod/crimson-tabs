const collapseState = {
    workspaces: {},
    sections: {}
};
let searchText = "";
async function loadCollapseState() {
    const saved = await chrome.storage.local.get(
        ["collapseState"]);
    if (saved.collapseState) {
        Object.assign(collapseState, saved.collapseState);
    }
}
async function saveCollapseState() {
    await chrome.storage.local.set({
        collapseState
    });
}

async function sortCurrentWorkspace(workspaceId){
    await chrome.runtime.sendMessage({
        action:
            "sortWorkspace",
        workspaceId:
            workspaceId
    });
}

function getWorkspaceStats(tabs) {
    const stats = {
        total: tabs.length,
        loaded: 0,
        unloaded: 0,
        discarded: 0,
        pinned: 0,
        islands: new Set(),
        domains: new Set()
    };
    for (const tab of tabs) {
        if (tab.status === "complete") {
            stats.loaded++;
        } else if (tab.status === "unloaded") {
            stats.unloaded++;
        }
        if (tab.discarded) {
            stats.discarded++;
        }
        if (tab.pinned) {
            stats.pinned++;
        }
        if (tab.groupId !== -1) {
            stats.islands.add(tab.groupId);
        }
        try {
            stats.domains.add(new URL(tab.url).hostname);
        } catch {}
    }
    return {
        total: stats.total,
        loaded: stats.loaded,
        unloaded: stats.unloaded,
        discarded: stats.discarded,
        pinned: stats.pinned,
        islands: stats.islands.size,
        domains: stats.domains.size
    };
}

function addTabSection(parent, title, tabs) {
    const header = document.createElement("div");
    header.className = "section-header subsection";
    header.textContent = "▼ " + title;
    const content = document.createElement("div");
    content.className = "subsection";
    header.onclick = () => {
        const collapsed = content.classList.toggle("hidden");
        header.textContent = (collapsed ? "▶ " : "▼ ") + title;
    };
    for (const tab of tabs) {
        addTabItem(content, tab);
    }
    parent.appendChild(header);
    parent.appendChild(content);
}

function getFavicon(tab) {
    if (!tab.favIconUrl) {
        return "";
    }
    if (tab.favIconUrl.startsWith("chrome-extension://")) {
        return "";
    }
    if (tab.favIconUrl.startsWith("chrome://")) {
        return "";
    }
    if (tab.favIconUrl.startsWith("opera://")) {
        return "";
    }
    return tab.favIconUrl;
}

function addTabItem(parent, tab) {
    const item = document.createElement("div");
    item.className = "tab";
    if (tab.active) {
        item.classList.add("active");
    }
    item.draggable = true;
    const favicon = document.createElement("img");
    favicon.className = "favicon";
    const icon = getFavicon(tab);
    if (icon) {
        favicon.src = icon;
    } else {
        favicon.src = "default-icon.png";
    }
    favicon.onerror = () => {
        favicon.src = "data:image/svg+xml," + encodeURIComponent(`
				<svg xmlns="http://www.w3.org/2000/svg"
					 width="16"
					 height="16">
					<rect width="16"
						  height="16"
						  rx="3"
						  fill="#888"/>
				</svg>
				`);
    };
    const title = document.createElement("span");
    title.className = "tab-title";
    title.textContent = tab.title || tab.url;
    const close = document.createElement("span");
    close.className = "close-tab";
    close.textContent = "×";
    close.title = "Close tab";
    close.onclick = async event => {
        event.stopPropagation();
        await chrome.tabs.remove(tab.id);
    };
    title.title = tab.title || tab.url;
    item.appendChild(favicon);
    item.appendChild(title);
    item.appendChild(close);
    item.onclick = () => {
        chrome.tabs.update(tab.id, {
            active: true
        });
    };
    item.addEventListener("dragstart", event => {
        event.dataTransfer.setData("text/tab-id", tab.id);
    });
    item.addEventListener("dragover", event => {
        event.preventDefault();
    });
    item.addEventListener("drop", async event => {
        event.preventDefault();
        const draggedId = Number(event.dataTransfer.getData("text/tab-id"));
        if (draggedId === tab.id) {
            return;
        }
        const target = await chrome.tabs.get(tab.id);
        await chrome.tabs.move(draggedId, {
            index: target.index
        });
    });
	item.addEventListener("mousedown", async event => {
		if (event.button !== 1) {
			return;
		}
		event.preventDefault();
		event.stopPropagation();
		try {
			await chrome.tabs.remove(tab.id);
		} catch (err) {
			console.error(err);
		}
	});
    parent.appendChild(item);
}

function findDuplicateTabs(tabs) {
    const urls = {};
    const duplicates = [];
    for (const tab of tabs) {
        if (!tab.url) continue;
        const url = tab.url.split("#")[0];
        if (!urls[url]) {
            urls[url] = [];
        }
        urls[url].push(tab);
    }
    for (const url of Object.keys(urls)) {
        if (urls[url].length > 1) {
            duplicates.push(urls[url]);
        }
    }
    return duplicates;
}

function updateWorkspaceHeader(header, workspace, collapsed, activeWorkspace) {
    const duplicates = findDuplicateTabs(workspace.tabs);
    header.textContent = (collapsed ? "▶ " : "▼ ") + workspace.name + " (" + workspace.tabs.length + " tabs)" + (workspace.id === activeWorkspace ? " ★" : "") + (duplicates.length ? " ⚠ Duplicate tabs: " + duplicates.length : "");
}

async function loadTabs() {
    await loadCollapseState();
    const container = document.getElementById("tabs");
    try {
        const tabs = await chrome.tabs.query({});
		const activeTab = tabs.find(tab => tab.active);
        const activeWorkspace = activeTab?.workspaceId;
        const workspaces = {};
        for (const tab of tabs) {
            if (searchText) {
                const title = (tab.title || "").toLowerCase();
                const url = (tab.url || "").toLowerCase();
                const workspace = (tab.workspaceName || "").toLowerCase();
                if (!title.includes(searchText) && !url.includes(searchText) && !workspace.includes(searchText)) {
                    continue;
                }
            }
            const id = tab.workspaceId || "unknown";
            if (!workspaces[id]) {
                workspaces[id] = {
                    id: id,
                    name: tab.workspaceName || "Unknown Workspace",
                    tabs: []
                };
            }
            workspaces[id].tabs.push(tab);
        }
        const workspaceList = Object.values(workspaces);
        workspaceList.sort((a, b) => {
            if (a.id === activeWorkspace) return -1;
            if (b.id === activeWorkspace) return 1;
            return a.name.localeCompare(b.name);
        });
        container.innerHTML = "";
        for (const workspace of workspaceList) {
            const workspaceDiv = document.createElement("div");
            workspaceDiv.className = "workspace";
			
            const workspaceHeader = document.createElement("div");
            workspaceHeader.className = "section-header workspace-header";
			if (workspace.id === activeWorkspace) {
				workspaceHeader.classList.add("active-workspace");
			}
            
			const workspaceContent = document.createElement("div");
            if (workspace.id !== activeWorkspace && collapseState.workspaces[workspace.id] === undefined) {
                collapseState.workspaces[workspace.id] = true;
            }
            
			const collapsed = collapseState.workspaces[workspace.id];
            if (collapsed) {
                workspaceContent.classList.add("hidden");
            }
            
			const stats = getWorkspaceStats(workspace.tabs);
            updateWorkspaceHeader(
				workspaceHeader,
				workspace,
				collapsed,
				activeWorkspace
			);
            workspaceHeader.onclick = async () => {
                const collapsed = workspaceContent.classList.toggle("hidden");
                collapseState.workspaces[workspace.id] = collapsed;
                updateWorkspaceHeader(
					workspaceHeader,
					workspace,
					collapsed,
					activeWorkspace
				);
                await saveCollapseState();
            };
            workspaceDiv.appendChild(workspaceHeader);
			
			const statsLine = document.createElement("div");
            statsLine.className = "workspace-stats";
            statsLine.textContent = stats.loaded + " active • " + stats.unloaded + " unloaded • " + stats.discarded + " discarded • " + stats.islands + " islands • " + stats.domains + " domains";
            workspaceContent.appendChild(statsLine);
            const pinnedTabs = workspace.tabs.filter(tab => tab.pinned);
            if (pinnedTabs.length) {
                addTabSection(workspaceContent, "📌 Pinned", pinnedTabs);
            }
            const islands = {};
            for (const tab of workspace.tabs) {
                if (!tab.pinned && tab.groupId !== -1) {
                    if (!islands[tab.groupId]) {
                        islands[tab.groupId] = [];
                    }
                    islands[tab.groupId].push(tab);
                }
            }
            for (const groupId of Object.keys(islands)) {
                addTabSection(workspaceContent, "Tab Island", islands[groupId]);
            }
            const looseTabs = workspace.tabs.filter(tab => !tab.pinned && tab.groupId === -1);
            for (const tab of looseTabs) {
                addTabItem(workspaceContent, tab);
            }
            workspaceDiv.appendChild(workspaceContent);
            container.appendChild(workspaceDiv);
        }
    } catch (error) {
        console.error("Sidebar error:", error);
        container.textContent = error.message;
    }
}

loadTabs();
chrome.tabs.onCreated.addListener(loadTabs);
chrome.tabs.onRemoved.addListener(loadTabs);
chrome.tabs.onUpdated.addListener(loadTabs);
chrome.tabs.onActivated.addListener(loadTabs);
chrome.tabs.onMoved.addListener(loadTabs);

document.getElementById("search").addEventListener("input", event => {
    searchText = event.target.value.trim().toLowerCase();
    loadTabs();
});

document.getElementById("sortButton").onclick = async () => {
    const tabs = await chrome.tabs.query({});
    const activeTab = tabs.find(tab => tab.active);
    if (!activeTab) {
        return;
    }
    await chrome.runtime.sendMessage({
        action: "sortWorkspace",
        workspaceId: activeTab.workspaceId
    });
};

