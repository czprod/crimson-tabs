importScripts(
    "sorter.js"
);

async function updateWorkspaceBadge() {
    if (typeof opr === "undefined" || !opr?.sidebarAction) {
        return;
    }
    try {
        const tabs = await chrome.tabs.query({
            currentWindow: true
        });
        const activeTab = tabs.find(tab => tab.active);
        if (!activeTab) {
            return;
        }
        const workspaceId = activeTab.workspaceId;
        const workspaceTabs = tabs.filter(tab => tab.workspaceId === workspaceId);
        const count = workspaceTabs.length;
        await opr.sidebarAction.setBadgeText({
            text: String(count)
        });
        await opr.sidebarAction.setBadgeBackgroundColor({
            color: "#dc143c"
        });
    } catch (error) {
        console.error("Badge update failed:", error);
    }
}

chrome.runtime.onMessage.addListener(
    message => {
        if (
            message.action === "sortWorkspace"
        ) {
			sortWorkspace(
                message.workspaceId
            );
        }
    }
);

chrome.tabs.onCreated.addListener(updateWorkspaceBadge);
chrome.tabs.onRemoved.addListener(updateWorkspaceBadge);
chrome.tabs.onActivated.addListener(updateWorkspaceBadge);
chrome.tabs.onUpdated.addListener(updateWorkspaceBadge);
chrome.tabs.onMoved.addListener(updateWorkspaceBadge);
updateWorkspaceBadge();