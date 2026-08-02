function sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
}

function isNormalWebTab(url) {
    return (url && (url.startsWith("http://") || url.startsWith("https://")));
}

function getMainDomain(url) {
    try {
        const hostname = new URL(url).hostname.replace(/^www\./, "");
        const parts = hostname.split(".");
        if (parts.length <= 2) {
            return hostname;
        }
        const commonSecondLevelDomains = ["co.uk", "org.uk", "ac.uk", "gov.uk", "com.au", "net.au", "org.au", "co.nz", "co.jp", "com.br", "com.tr"];
        const lastTwo = parts.slice(-2).join(".");
        if (commonSecondLevelDomains.includes(lastTwo)) {
            return parts.slice(-3).join(".");
        }
        return lastTwo;
    } catch {
        return "";
    }
}

async function sortWorkspace(workspaceId) {
    const allTabs = await chrome.tabs.query({
        currentWindow: true
    });
    const workspaceTabs = allTabs.filter(tab => tab.workspaceId === workspaceId);
    const movableTabs = workspaceTabs.filter(tab => !tab.pinned && tab.groupId === -1 && isNormalWebTab(tab.url));
    const sortedTabs = [...movableTabs].sort(
        (a, b) => {
            const domainA = getMainDomain(a.url);
            const domainB = getMainDomain(b.url);
            if (domainA !== domainB) {
                return domainA.localeCompare(domainB);
            }
            return a.index - b.index;
        });
    const protectedTabs = workspaceTabs.filter(tab => tab.pinned || tab.groupId !== -1);
    const startIndex = Math.max(...protectedTabs.map(tab => tab.index), -1) + 1;
    for (let i = 0; i < sortedTabs.length; i++) {
        const targetIndex = startIndex + i;
        const currentTab = await chrome.tabs.get(sortedTabs[i].id);
        if (currentTab.index !== targetIndex) {
            await chrome.tabs.move(currentTab.id, {
                index: targetIndex
            });
            await sleep(50);
        }
    }
    await createDomainIslands(workspaceId);
}

async function createDomainIslands(workspaceId) {
    const allTabs = await chrome.tabs.query({
        currentWindow: true
    });
    const workspaceTabs = allTabs.filter(tab => tab.workspaceId === workspaceId);
    const domainGroups = {};
    for (const tab of workspaceTabs) {
        if (tab.pinned || tab.groupId !== -1 || !isNormalWebTab(tab.url)) {
            continue;
        }
        const domain = getMainDomain(tab.url);
        if (!domainGroups[domain]) {
            domainGroups[domain] = [];
        }
        domainGroups[domain].push(tab);
    }
    for (const domain of Object.keys(domainGroups)) {
        const tabs = domainGroups[domain];
        if (tabs.length >= 3) {
            await chrome.tabs.group({
                tabIds: tabs.map(tab => tab.id)
            });
            await sleep(100);
        }
    }
}