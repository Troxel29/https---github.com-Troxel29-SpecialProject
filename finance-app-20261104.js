import { coaAccounts, coaCategories, coaPossibleMatches, coaSource } from "./chart-of-accounts-data.js?v=20261119-monthly-report";

const authScreen = document.querySelector("#auth-screen");
const appShell = document.querySelector(".app-shell");
const authForm = document.querySelector("#auth-form");
const authMessage = document.querySelector("#auth-message");
const authPassword = document.querySelector("#auth-password");
const authSubmit = document.querySelector("#auth-submit");
const authReset = document.querySelector("#auth-reset");
const passwordChangeScreen = document.querySelector("#password-change-screen");
const passwordChangeForm = document.querySelector("#password-change-form");
const passwordChangeMessage = document.querySelector("#password-change-message");
const workspaceAlert = document.querySelector("#workspace-alert");
const entryDialog = document.querySelector("#entry-dialog");
const dialogMessage = document.querySelector("#dialog-message");
let csrfToken = "";
let sessionInitialization = null;
let activeOrganizationId = null;
let canManagePettyCash = false;
let canManageUsers = false;
let canManageFinanceRecords = false;
let canUseRequests = false;
let canManageAllocations = false;
let canViewMonthlyReport = false;
let currentRole = "member";
let currentIsDgcDelegate = false;
let userId = "";
let monthlyReportPreview = null;
let selectedRequestCoaAccount = null;
let selectedAllocationCoaAccount = null;
const maxRequestCodeLines = 100;
const monthlyCodeBudgetAccounts = [
	{ code: "3 2 00 00", name: "FIXED ASSETS (CAPITAL GOODS)" },
	{ code: "2 5 00 00", name: "USE OF GOODS AND SERVICES" },
	{ code: "2 4 00 00", name: "UTILITIES AND COMMUNICATION SERVICES" },
	{ code: "2 2 00 00", name: "TRAVEL EXPENSES & SUBSISTENCE" },
	{ code: "2 1 00 00", name: "COMPENSATION OF EMPLOYEES" }
];
let financeData = { accounts: [], transactions: [], budgets: [], petty_cash: [] };
let requestData = { allocations: [], code_budgets: [], monthly_code_budgets: [], requests: [], delegation: { active: false, alternate_name: null } };

async function apiRequest(action, { method = "GET", body, query = {} } = {}) {
	if (method !== "GET" && !csrfToken && action !== "session") {
		await ensureSessionReady();
	}
	const headers = { Accept: "application/json" };
	if (body !== undefined) headers["Content-Type"] = "application/json";
	if (method !== "GET" && csrfToken) headers["X-CSRF-Token"] = csrfToken;
	const search = new URLSearchParams({ action });
	Object.entries(query).forEach(([key, value]) => search.set(key, value));
	const response = await fetch(`api.php?${search}`, {
		method,
		headers,
		credentials: "same-origin",
		body: body === undefined ? undefined : JSON.stringify(body)
	});
	const result = await response.json();
	if (!response.ok) {
		if (result.must_change_password) {
			passwordChangeMessage.textContent = result.error || "Change your temporary password to continue.";
			passwordChangeMessage.classList.remove("is-error");
			showSession({ must_change_password: true });
		}
		throw new Error(result.error || "The server could not complete the request.");
	}
	return result;
}

function showSession(user) {
	const isSignedIn = Boolean(user);
	const mustChangePassword = Boolean(user?.must_change_password);
	authScreen.hidden = isSignedIn;
	passwordChangeScreen.hidden = !mustChangePassword;
	appShell.hidden = !isSignedIn || mustChangePassword;
}

async function ensureSessionReady() {
	if (csrfToken) return;
	if (!sessionInitialization) {
		sessionInitialization = apiRequest("session").then((session) => {
			if (!session.csrf_token) {
				throw new Error("The server did not start a secure session. Reload the page and try again.");
			}
			csrfToken = session.csrf_token;
			showSession(session.user);
		});
	}
	await sessionInitialization;
}

function clearMonthlyReportPreview() {
	monthlyReportPreview = null;
	const preview = document.querySelector("#monthly-report-preview");
	if (preview) {
		preview.replaceChildren();
		preview.hidden = true;
	}
	const download = document.querySelector("#monthly-report-download");
	if (download) download.disabled = true;
	const print = document.querySelector("#monthly-report-print");
	if (print) print.disabled = true;
}

function setAuthMessage(message, isError = false) {
	authMessage.textContent = message;
	authMessage.classList.toggle("is-error", isError);
}

authForm.addEventListener("submit", async (event) => {
	event.preventDefault();
	const formData = new FormData(authForm);
	const email = formData.get("email").trim();
	const password = formData.get("password");
	authSubmit.disabled = true;
	setAuthMessage("Signing in...");

	try {
		await ensureSessionReady();
		const result = await apiRequest("signin", {
			method: "POST",
			body: { email, password }
		});
		csrfToken = result.csrf_token;
		setAuthMessage("");
		showSession(result.user);
		if (result.user.must_change_password) {
			passwordChangeMessage.textContent = "";
			return;
		}
		await loadWorkspace(result.user);
	} catch (error) {
		setAuthMessage(error.message || "Could not connect. Check your connection and try again.", true);
	} finally {
		authSubmit.disabled = false;
	}
});

authReset.addEventListener("click", () => {
	setAuthMessage("Password reset email is not configured. Contact your finance system administrator.");
});

passwordChangeForm.addEventListener("submit", async (event) => {
	event.preventDefault();
	const formData = new FormData(passwordChangeForm);
	const password = formData.get("password");
	const confirmation = formData.get("confirm_password");
	if (password !== confirmation) {
		passwordChangeMessage.textContent = "The passwords do not match.";
		passwordChangeMessage.classList.add("is-error");
		return;
	}
	const submitButton = document.querySelector("#password-change-submit");
	submitButton.disabled = true;
	passwordChangeMessage.textContent = "Updating password...";
	passwordChangeMessage.classList.remove("is-error");
	try {
		const result = await apiRequest("change-password", { method: "POST", body: { password } });
		passwordChangeForm.reset();
		showSession(result.user);
		await loadWorkspace(result.user);
	} catch (error) {
		passwordChangeMessage.textContent = error.message || "Could not update your password.";
		passwordChangeMessage.classList.add("is-error");
	} finally {
		submitButton.disabled = false;
	}
});

document.querySelector("#password-change-signout").addEventListener("click", async () => {
	try {
		const result = await apiRequest("signout", { method: "POST" });
		csrfToken = result.csrf_token || "";
		activeOrganizationId = null;
		canManagePettyCash = false;
		canManageUsers = false;
		canManageFinanceRecords = false;
		canUseRequests = false;
		canManageAllocations = false;
		canViewMonthlyReport = false;
		currentRole = "member";
		currentIsDgcDelegate = false;
		userId = "";
		clearMonthlyReportPreview();
		document.querySelector("#monthly-report-panel").hidden = true;
		document.querySelector("#user-management-link").hidden = true;
		document.querySelector("#requests-link").hidden = true;
		requestData = { allocations: [], code_budgets: [], monthly_code_budgets: [], requests: [], delegation: { active: false, alternate_name: null } };
		document.querySelector("#allocation-entry-panel").hidden = true;
		document.querySelector("#allocation-list").hidden = true;
		document.querySelector("#annual-code-budget-panel").hidden = true;
		document.querySelector("#monthly-code-budget-panel").hidden = true;
		document.querySelector("#request-entry-panel").hidden = true;
		document.querySelector("#delegation-panel").hidden = true;
		document.querySelector("#add-petty-cash").hidden = true;
		document.querySelector("[data-entry-mode='petty-cash']").hidden = true;
		document.querySelectorAll("[data-open-entry]:not(#add-petty-cash)").forEach((button) => { button.hidden = true; });
		showSession(null);
		setAuthMessage("You have been signed out.");
	} catch (error) {
		passwordChangeMessage.textContent = error.message || "Could not sign out.";
		passwordChangeMessage.classList.add("is-error");
	}
});

sessionInitialization = apiRequest("session").then(async (session) => {
	if (!session.csrf_token) throw new Error("The server did not start a secure session. Reload the page and try again.");
	csrfToken = session.csrf_token;
	showSession(session.user);
	if (session.user && !session.user.must_change_password) {
		await loadWorkspace(session.user);
	} else {
		activeOrganizationId = null;
		canManagePettyCash = false;
		canManageUsers = false;
		canManageFinanceRecords = false;
		canUseRequests = false;
		canManageAllocations = false;
		currentRole = "member";
		currentIsDgcDelegate = false;
		userId = "";
		document.querySelector("#user-management-link").hidden = true;
		document.querySelector("#requests-link").hidden = true;
		requestData = { allocations: [], code_budgets: [], monthly_code_budgets: [], requests: [], delegation: { active: false, alternate_name: null } };
		document.querySelector("#allocation-entry-panel").hidden = true;
		document.querySelector("#allocation-list").hidden = true;
		document.querySelector("#annual-code-budget-panel").hidden = true;
		document.querySelector("#monthly-code-budget-panel").hidden = true;
		document.querySelector("#request-entry-panel").hidden = true;
		document.querySelector("#delegation-panel").hidden = true;
		document.querySelector("#add-petty-cash").hidden = true;
		document.querySelector("[data-entry-mode='petty-cash']").hidden = true;
		document.querySelectorAll("[data-open-entry]:not(#add-petty-cash)").forEach((button) => { button.hidden = true; });
		financeData = { accounts: [], transactions: [], budgets: [], petty_cash: [] };
		document.querySelector("#allocation-entry-panel").hidden = true;
		document.querySelector("#request-entry-panel").hidden = true;
		document.querySelector("#delegation-panel").hidden = true;
		updatePageFromHash();
		renderDashboard();
	}
}).catch((error) => {
	showSession(null);
	setAuthMessage(error.message || "Could not connect to the server.", true);
});

const today = new Date();
const readableDate = new Intl.DateTimeFormat("en-GB", {
	weekday: "long",
	day: "numeric",
	month: "long",
	year: "numeric"
}).format(today);

document.querySelector("#current-date").textContent = readableDate;
document.querySelector("#welcome-date").textContent = readableDate;

function setWorkspaceMessage(message, isError = false) {
	workspaceAlert.textContent = message;
	workspaceAlert.hidden = !message;
	workspaceAlert.classList.toggle("is-error", isError);
}

function money(amount) {
	return new Intl.NumberFormat("en-JM", {
		style: "currency",
		currency: "JMD",
		minimumFractionDigits: 2
	}).format(Number(amount) || 0);
}

function addTextElement(parent, tagName, className, text) {
	const element = document.createElement(tagName);
	if (className) element.className = className;
	element.textContent = text;
	parent.append(element);
	return element;
}

function renderEmptyState(container, message) {
	container.replaceChildren();
	addTextElement(container, "p", "empty-state", message);
}

function setUserManagerMessage(message, isError = false) {
	const alert = document.querySelector("#user-manager-message");
	alert.textContent = message;
	alert.hidden = !message;
	alert.classList.toggle("is-error", isError);
}

async function loadUsers() {
	if (!canManageUsers) return;
	const container = document.querySelector("#user-list");
	try {
		const result = await apiRequest("users");
		renderUsers(result.users);
		setUserManagerMessage("");
	} catch (error) {
		renderEmptyState(container, "Could not load workspace users.");
		setUserManagerMessage(`Could not load workspace users: ${error.message}`, true);
	}
}

function renderUsers(users) {
	const container = document.querySelector("#user-list");
	container.replaceChildren();
	if (!users.length) {
		const row = document.createElement("tr");
		const cell = addTextElement(row, "td", "empty-state", "No workspace users found.");
		cell.colSpan = 5;
		container.append(row);
		return;
	}

	users.forEach((user) => {
		const row = document.createElement("tr");
		row.dataset.userId = user.id;
		addTextElement(row, "td", "", user.display_name);
		addTextElement(row, "td", "", user.email);
		const roleCell = document.createElement("td");
		const roleSelect = document.createElement("select");
		roleSelect.setAttribute("aria-label", `Role for ${user.display_name}`);
		[
			["member", "View-only member"],
			["accounts", "Accounts"],
			["hr", "HR"],
			["analytic_advisory", "Analytic & Advisory"],
			["dgc", "DGC leadership"],
			["admin", "IT Administrator"]
		].forEach(([value, label]) => {
			const option = document.createElement("option");
			option.value = value;
			option.textContent = label;
			option.selected = user.role === value;
			roleSelect.append(option);
		});
		roleCell.append(roleSelect);
		row.append(roleCell);
		const delegateCell = addTextElement(row, "td", "", user.role === "analytic_advisory" && user.is_dgc_delegate ? "Designated" : "—");
		const actions = document.createElement("td");
		actions.className = "user-row-actions";
		const roleButton = addTextElement(actions, "button", "user-action-button", "Save role");
		roleButton.type = "button";
		roleButton.dataset.userAction = "update-role";
		if (user.id === userId) roleButton.disabled = true;
		if (user.role === "analytic_advisory") {
			const delegateButton = addTextElement(actions, "button", "user-action-button", user.is_dgc_delegate ? "Remove alternate" : "Set as alternate");
			delegateButton.type = "button";
			delegateButton.dataset.userAction = "set-delegate";
			delegateButton.dataset.isDgcDelegate = String(!user.is_dgc_delegate);
			delegateCell.textContent = user.is_dgc_delegate ? "Designated alternate" : "—";
		}
		const resetButton = addTextElement(actions, "button", "user-action-button", "Reset password");
		resetButton.type = "button";
		resetButton.dataset.userAction = "reset-password";
		if (user.id === userId) resetButton.disabled = true;
		const removeButton = addTextElement(actions, "button", "user-action-button user-remove-button", "Remove access");
		removeButton.type = "button";
		removeButton.dataset.userAction = "remove";
		if (user.id === userId) removeButton.disabled = true;
		row.append(actions);
		container.append(row);
	});
}

function showTemporaryPassword(email, password, operationLabel) {
	const panel = document.querySelector("#user-access-result");
	panel.replaceChildren();
	addTextElement(panel, "h2", "", operationLabel);
	addTextElement(panel, "p", "", `Login: ${email}`);
	addTextElement(panel, "p", "user-manager-help", "Share this temporary password privately. It is shown only now, is not saved for later viewing, and must be changed at first sign-in.");
	const passwordRow = document.createElement("div");
	passwordRow.className = "temporary-password-row";
	addTextElement(passwordRow, "code", "", password);
	const copyButton = addTextElement(passwordRow, "button", "user-action-button", "Copy password");
	copyButton.type = "button";
	copyButton.addEventListener("click", async () => {
		try {
			await navigator.clipboard.writeText(password);
			copyButton.textContent = "Copied";
		} catch (error) {
			setUserManagerMessage(`Could not copy the password: ${error.message}`, true);
		}
	});
	panel.append(passwordRow);
	const dismissButton = addTextElement(panel, "button", "user-action-button", "Dismiss");
	dismissButton.type = "button";
	dismissButton.addEventListener("click", () => {
		panel.replaceChildren();
		panel.hidden = true;
	});
	panel.hidden = false;
}

function userRoleLabel(role) {
	return ({
		admin: "IT Administrator",
		accounts: "Accounts",
		hr: "HR",
		analytic_advisory: "Analytic & Advisory",
		dgc: "DGC leadership",
		member: "View-only member"
	})[role] || "Unknown role";
}

async function submitUserOperation(body) {
	return apiRequest("user-management", { method: "POST", body });
}

document.querySelector("#create-user-form").addEventListener("submit", async (event) => {
	event.preventDefault();
	const form = event.currentTarget;
	const submitButton = form.querySelector("[type='submit']");
	const data = Object.fromEntries(new FormData(form));
	submitButton.disabled = true;
	setUserManagerMessage("Creating staff login...");
	try {
		const result = await submitUserOperation({ operation: "create", ...data });
		showTemporaryPassword(data.email, result.temporary_password, "Login created");
		form.reset();
		await loadUsers();
	} catch (error) {
		setUserManagerMessage(error.message || "Could not create this login.", true);
	} finally {
		submitButton.disabled = false;
	}
});

document.querySelector("#add-existing-user-form").addEventListener("submit", async (event) => {
	event.preventDefault();
	const form = event.currentTarget;
	const submitButton = form.querySelector("[type='submit']");
	const data = Object.fromEntries(new FormData(form));
	submitButton.disabled = true;
	setUserManagerMessage("Adding existing account...");
	try {
		await submitUserOperation({ operation: "add-existing", ...data });
		form.reset();
		await loadUsers();
		setUserManagerMessage("Existing account added to this workspace.");
	} catch (error) {
		setUserManagerMessage(error.message || "Could not add this account.", true);
	} finally {
		submitButton.disabled = false;
	}
});

document.querySelector("#user-list").addEventListener("click", async (event) => {
	const button = event.target.closest("[data-user-action]");
	if (!button) return;
	const row = button.closest("tr[data-user-id]");
	if (!row) return;
	const targetUserId = row.dataset.userId;
	const operation = button.dataset.userAction;
	const email = row.children[1].textContent;
	let body = { operation, user_id: targetUserId };

	if (operation === "update-role") {
		const role = row.querySelector("select").value;
		body = { ...body, role };
		if (role === "admin" && !window.confirm(`Give ${email} Administrator access? Administrators can manage workspace users.`)) return;
	} else if (operation === "set-delegate") {
		body.is_dgc_delegate = button.dataset.isDgcDelegate === "true";
		const message = body.is_dgc_delegate
			? `Designate ${email} as the one alternate approver? DGC leadership will still need to activate delegation.`
			: `Remove ${email} as alternate approver? Active delegation will be turned off.`;
		if (!window.confirm(message)) return;
	} else if (operation === "reset-password") {
		setUserManagerMessage(`Creating a new temporary password for ${email}...`);
	} else if (operation === "remove") {
		if (!window.confirm(`Remove ${email} from this workspace? Their login and any data they own will not be deleted.`)) return;
	}

	button.disabled = true;
	setUserManagerMessage("Updating user access...");
	try {
		const result = await submitUserOperation(body);
		if (operation === "reset-password") {
			showTemporaryPassword(email, result.temporary_password, "Temporary password created");
		}
		await loadUsers();
		if (operation === "remove") setUserManagerMessage("Workspace access removed. The user account itself was not deleted.");
		else if (operation === "update-role") setUserManagerMessage(`${email} is now a ${userRoleLabel(body.role)}.`);
		else if (operation === "set-delegate") setUserManagerMessage(body.is_dgc_delegate ? `${email} is now the designated alternate approver.` : "Alternate approver designation removed.");
	} catch (error) {
		setUserManagerMessage(error.message || "Could not update this account.", true);
	} finally {
		button.disabled = false;
	}
});

async function loadWorkspace(user) {
	if (!user) return;
	setWorkspaceMessage("Loading your finance workspace...");
	let workspace;
	try {
		workspace = await apiRequest("workspace");
	} catch (error) {
		setWorkspaceMessage(`Could not load workspace access: ${error.message}`, true);
		return;
	}
	const membership = workspace.membership;
	if (!membership) {
		activeOrganizationId = null;
		canManagePettyCash = false;
		canManageUsers = false;
		canManageFinanceRecords = false;
		canViewMonthlyReport = false;
		clearMonthlyReportPreview();
		document.querySelector("#monthly-report-panel").hidden = true;
		canUseRequests = false;
		canManageAllocations = false;
		currentRole = "member";
		currentIsDgcDelegate = false;
		userId = user.id;
		document.querySelector("#user-management-link").hidden = true;
		document.querySelector("#requests-link").hidden = true;
		requestData = { allocations: [], code_budgets: [], monthly_code_budgets: [], requests: [], delegation: { active: false, alternate_name: null } };
		document.querySelector("#allocation-entry-panel").hidden = true;
		document.querySelector("#allocation-list").hidden = true;
		document.querySelector("#annual-code-budget-panel").hidden = true;
		document.querySelector("#monthly-code-budget-panel").hidden = true;
		document.querySelector("#request-entry-panel").hidden = true;
		document.querySelector("#delegation-panel").hidden = true;
		document.querySelector("#add-petty-cash").hidden = true;
		document.querySelector("[data-entry-mode='petty-cash']").hidden = true;
		document.querySelectorAll("[data-open-entry]:not(#add-petty-cash)").forEach((button) => { button.hidden = true; });
		financeData = { accounts: [], transactions: [], budgets: [], petty_cash: [] };
		updatePageFromHash();
		renderDashboard();
		setWorkspaceMessage("This account is not assigned to a finance organization yet. Ask an administrator to add it to the organization.", true);
		return;
	}

	activeOrganizationId = membership.organization_id;
	userId = user.id;
	canManagePettyCash = Boolean(membership.can_manage_petty_cash);
	canManageUsers = membership.role === "admin" || Boolean(membership.can_manage_users);
	canManageFinanceRecords = ["admin", "accounts"].includes(membership.role);
	canUseRequests = true;
	canManageAllocations = membership.role === "accounts";
	canViewMonthlyReport = ["admin", "accounts", "hr", "analytic_advisory", "dgc"].includes(membership.role);
	if (!canViewMonthlyReport) clearMonthlyReportPreview();
	currentRole = membership.role;
	currentIsDgcDelegate = Boolean(membership.is_dgc_delegate);
	document.querySelector("#user-management-link").hidden = !canManageUsers;
	document.querySelector("#requests-link").hidden = !canUseRequests;
	updatePageFromHash();
	document.querySelectorAll("[data-open-entry]:not(#add-petty-cash)").forEach((button) => { button.hidden = !canManageFinanceRecords; });
	document.querySelector("#add-petty-cash").hidden = !canManagePettyCash;
	document.querySelector("[data-entry-mode='petty-cash']").hidden = !canManagePettyCash;
	const userLabel = user.display_name || user.email || "Finance user";
	document.querySelector("#user-name").textContent = userLabel;
	document.querySelector("#welcome-name").textContent = userLabel;
	const roleLabel = userRoleLabel(membership.role);
	document.querySelector("#user-role").textContent = roleLabel;
	const headerName = document.querySelector(".user-chip strong");
	const headerRole = document.querySelector(".user-chip small");
	if (headerName) headerName.textContent = userLabel;
	if (headerRole) headerRole.textContent = roleLabel;
	document.querySelector("#allocation-entry-panel").hidden = !canManageAllocations;
	document.querySelector("#annual-code-budget-panel").hidden = false;
	document.querySelector("#annual-code-budget-form").hidden = !canManageAllocations;
	document.querySelector("#annual-code-budget-readonly").hidden = canManageAllocations;
	document.querySelector("#monthly-code-budget-panel").hidden = membership.role === "member";
	populateCodeBudgetCodeOptions();
	document.querySelector("#monthly-report-panel").hidden = !canViewMonthlyReport;
	document.querySelector("#allocation-list").hidden = membership.role === "member";
	document.querySelector("#request-entry-panel").hidden = !canUseRequests;
	document.querySelector("#request-department-field").hidden = membership.role !== "member";
	if (membership.role === "dgc") {
		document.querySelector("#purchase-request-form [name='allocation_department']").value = "analytic_advisory";
	}
	document.querySelector("#requests-list-title").textContent = membership.role === "member"
		? "My purchase requests"
		: "Workspace purchase requests";
	document.querySelector("#requests-list-description").textContent = membership.role === "member"
		? "Track your requests through the Accounts, DGC approval, and payment stages."
		: "Every request must receive DGC approval before Accounts records the payment.";
	document.querySelector("#requests-description").textContent = membership.role === "member"
		? "Compile one or more account-code lines into a request and track them through the existing review chain."
		: "Accounts records each department's available allocation. Purchase requests pass through the required HR, Accounts, and DGC reviews before payment.";
	document.querySelector("#delegation-panel").hidden = !["dgc", "analytic_advisory"].includes(membership.role)
		|| (membership.role === "analytic_advisory" && !currentIsDgcDelegate);
	document.querySelector("#delegation-toggle").hidden = membership.role !== "dgc";

	try {
		await refreshWorkspaceData();
		if (canManageUsers && window.location.hash === "#users") await loadUsers();
		setWorkspaceMessage("");
	} catch (error) {
		setWorkspaceMessage(`Could not load finance records: ${error.message}`, true);
	}
}

async function refreshWorkspaceData() {
	if (!activeOrganizationId) return;
	const workspace = await apiRequest("workspace");
	financeData = {
		accounts: Array.isArray(workspace.accounts) ? workspace.accounts : [],
		transactions: Array.isArray(workspace.transactions) ? workspace.transactions : [],
		budgets: Array.isArray(workspace.budgets) ? workspace.budgets : [],
		petty_cash: Array.isArray(workspace.petty_cash) ? workspace.petty_cash : []
	};
	requestData = {
		allocations: Array.isArray(workspace.allocations) ? workspace.allocations : [],
		code_budgets: Array.isArray(workspace.code_budgets) ? workspace.code_budgets : [],
		monthly_code_budgets: Array.isArray(workspace.monthly_code_budgets) ? workspace.monthly_code_budgets : [],
		requests: Array.isArray(workspace.requests) ? workspace.requests : [],
		delegation: workspace.delegation || { active: false, alternate_name: null }
	};
	renderDashboard();
	renderRequestWorkspace();
}

function setRequestsMessage(message, isError = false) {
	const alert = document.querySelector("#requests-message");
	alert.textContent = message;
	alert.hidden = !message;
	alert.classList.toggle("is-error", isError);
}

function allocationDepartmentLabel(department) {
	return department === "analytic_advisory" ? "Analytic & Advisory (including DGC)" : "HR (including IT & Accounts)";
}

function requestStatusLabel(status) {
	return ({
		hr_review: "HR review",
		early_accounts_review: "Early funding check",
		accounts_review: "Accounts review",
		dgc_approval: "DGC approval",
		approved: "Approved for purchase",
		paid: "Payment recorded",
		rejected: "Rejected",
		needs_funding: "Additional funding needed"
	})[status] || status;
}

function renderRequestProgress(request) {
	const steps = [{ key: "submitted", label: "Submitted" }];
	if (request.is_early_request) steps.push({ key: "funding", label: "Funding check" });
	if (["admin", "accounts"].includes(request.requester_role)) {
		steps.push({ key: "hr", label: "HR review" });
	}
	steps.push(
		{ key: "accounts", label: "Accounts review" },
		{ key: "dgc", label: "DGC approval" },
		{ key: "approved", label: "Approved" },
		{ key: "paid", label: "Payment recorded" }
	);

	const stageByStatus = {
		hr_review: "hr",
		early_accounts_review: "funding",
		accounts_review: "accounts",
		dgc_approval: "dgc",
		approved: "approved",
		paid: "paid",
		needs_funding: request.is_early_request ? "funding" : "accounts"
	};
	if (request.status === "rejected") {
		stageByStatus.rejected = ({
			hr: "hr",
			accounts: "accounts",
			dgc: "dgc",
			analytic_advisory: "dgc"
		})[request.latest_actor_role] || "accounts";
	}
	const currentKey = stageByStatus[request.status] || "submitted";
	const currentIndex = steps.findIndex((step) => step.key === currentKey);
	const progress = document.createElement("ol");
	progress.className = "request-progress";
	progress.setAttribute("aria-label", `Request progress: ${requestStatusLabel(request.status)}`);
	steps.forEach((step, index) => {
		const item = document.createElement("li");
		item.className = index < currentIndex ? "is-complete" : index === currentIndex ? "is-current" : "";
		if (request.status === "rejected" && index === currentIndex) item.classList.add("is-rejected");
		if (index === currentIndex) item.setAttribute("aria-current", "step");
		addTextElement(item, "span", "request-progress-label", step.label);
		progress.append(item);
	});
	return progress;
}

function renderAllocations(allocations) {
	const container = document.querySelector("#allocation-list");
	container.replaceChildren();
	if (!allocations.length) {
		addTextElement(container, "p", "empty-state", "Accounts has not uploaded a department allocation yet.");
		return;
	}
	allocations.forEach((allocation) => {
		const card = document.createElement("article");
		card.className = "allocation-card";
		addTextElement(card, "h2", "", allocationDepartmentLabel(allocation.department));
		addTextElement(card, "p", "allocation-period", `${allocation.period_start} to ${allocation.period_end}`);
		const values = document.createElement("dl");
		[
			["Allocated", allocation.allocated_amount],
			["Committed", allocation.reserved_amount],
			["Available", allocation.available_amount]
		].forEach(([label, amount]) => {
			addTextElement(values, "dt", "", label);
			addTextElement(values, "dd", "", money(amount));
		});
		card.append(values);
		container.append(card);
	});
}

function addRequestAction(actions, label, operation, decision, requestId, noteRequired = false) {
	const button = addTextElement(actions, "button", "user-action-button", label);
	button.type = "button";
	button.dataset.requestOperation = operation;
	button.dataset.requestDecision = decision;
	button.dataset.requestId = requestId;
	button.dataset.noteRequired = String(noteRequired);
}

function renderPurchaseRequests(requests) {
	const container = document.querySelector("#requests-list");
	container.replaceChildren();
	if (!requests.length) {
		addTextElement(container, "p", "empty-state", currentRole === "member"
			? "You have not submitted any purchase requests yet."
			: "No purchase requests yet.");
		return;
	}
	requests.forEach((request) => {
		const card = document.createElement("article");
		card.className = "purchase-request-card";
		const heading = document.createElement("div");
		heading.className = "purchase-request-heading";
		addTextElement(heading, "h3", "", request.item_name);
		addTextElement(heading, "span", "request-status", requestStatusLabel(request.status));
		card.append(heading);
		card.append(renderRequestProgress(request));
		addTextElement(card, "p", "request-summary", `${allocationDepartmentLabel(request.allocation_department)} · ${money(request.amount)} · Needed by ${request.requested_for}`);
		const weeklyAmounts = [1, 2, 3, 4, 5]
			.map((week) => ({ week, amount: Number(request[`week_${week}_amount`]) || 0 }))
			.filter(({ amount }) => amount > 0)
			.map(({ week, amount }) => `Week ${week}: ${money(amount)}`);
		if (weeklyAmounts.length) addTextElement(card, "p", "request-meta", `Weekly plan: ${weeklyAmounts.join(" · ")}`);
		addTextElement(card, "p", "request-purpose", request.purpose);
		addTextElement(card, "p", "request-code", `Suggested code: ${request.coa_code} — ${request.coa_name}`);
		addTextElement(card, "p", "request-meta", `Submitted by ${request.requester_name}${request.is_early_request ? " · Early funding assessment" : ""}`);
		if (request.payment_reference) addTextElement(card, "p", "request-meta", `Payment reference: ${request.payment_reference}`);
		if (request.latest_note) addTextElement(card, "p", "request-review-note", `Latest review note: ${request.latest_note}`);
		const actions = document.createElement("div");
		actions.className = "request-actions";
		const isRequester = request.requested_by === userId;
		if (!isRequester && currentRole === "hr" && request.status === "hr_review") {
			addRequestAction(actions, "Pass to Accounts", "hr-review", "approve", request.id);
			addRequestAction(actions, "Reject", "hr-review", "reject", request.id, true);
		}
		if (!isRequester && currentRole === "accounts" && ["early_accounts_review", "needs_funding"].includes(request.status)) {
			addRequestAction(actions, "Funds available — continue", "accounts-funding", "funds_available", request.id);
			addRequestAction(actions, "More funding needed", "accounts-funding", "needs_funding", request.id, true);
		}
		if (!isRequester && currentRole === "accounts" && request.status === "accounts_review") {
			addRequestAction(actions, "Confirm code & send to DGC", "accounts-review", "approve", request.id);
			addRequestAction(actions, "Mark needs funding", "accounts-review", "needs_funding", request.id, true);
			addRequestAction(actions, "Reject", "accounts-review", "reject", request.id, true);
		}
		if (currentRole === "accounts" && request.status === "approved") {
			addRequestAction(actions, "Record payment", "accounts-payment", "paid", request.id, true);
		}
		const canReviewAsDelegate = currentIsDgcDelegate && requestData.delegation.active;
		const canReviewForDgc = request.requester_role === "dgc" && canReviewAsDelegate;
		const canReviewNormally = request.requester_role !== "dgc" && (currentRole === "dgc" || canReviewAsDelegate);
		if (!isRequester && request.status === "dgc_approval" && (canReviewForDgc || canReviewNormally)) {
			addRequestAction(actions, "Approve purchase", "dgc-review", "approve", request.id);
			addRequestAction(actions, "Reject", "dgc-review", "reject", request.id, true);
		}
		if (actions.childElementCount) card.append(actions);
		container.append(card);
	});
}

function renderRequestWorkspace() {
	renderAllocations(requestData.allocations);
	renderAnnualCodeBudgets(requestData.code_budgets);
	renderMonthlyCodeBudgets(requestData.monthly_code_budgets);
	if (canManageAllocations) fillAllocationCodeLines();
	renderPurchaseRequests(requestData.requests);
	const delegationPanel = document.querySelector("#delegation-panel");
	const delegationToggle = document.querySelector("#delegation-toggle");
	if (delegationPanel && !delegationPanel.hidden) {
		const description = document.querySelector("#delegation-description");
		const alternateName = requestData.delegation.alternate_name || "No alternate approver is designated";
		description.textContent = `${alternateName}. ${requestData.delegation.active
			? "Alternate approval is active until DGC leadership turns it off."
			: "Alternate approval is currently inactive."}`;
		if (currentRole === "dgc") {
			delegationToggle.textContent = requestData.delegation.active
				? "Deactivate alternate approval"
				: "Activate alternate approval";
		}
	}
}

function currentFinancialYearStart() {
	const now = new Date();
	return now.getFullYear() - (now.getMonth() < 3 ? 1 : 0);
}

function requestFinancialYearStart() {
	const month = document.querySelector("#purchase-request-form [name='report_month']").value;
	if (!/^\d{4}-\d{2}$/.test(month)) return currentFinancialYearStart();
	const [year, monthNumber] = month.split("-").map(Number);
	return year - (monthNumber < 4 ? 1 : 0);
}

function financialYearLabel(startYear) {
	return `${startYear}-${Number(startYear) + 1}`;
}

function populateCodeBudgetCodeOptions() {
	const select = document.querySelector("#annual-code-budget-form [name='coa_code']");
	document.querySelector("#annual-code-budget-form [name='financial_year_start']").value = currentFinancialYearStart();
	if (!select || select.options.length > 1) return;
	coaAccounts.forEach((account) => {
		const option = document.createElement("option");
		option.value = account.code;
		option.textContent = `${account.code} — ${account.name}`;
		select.append(option);
	});
}

function requestDepartmentForBudgetGuide() {
	if (["admin", "accounts", "hr"].includes(currentRole)) return "hr";
	if (currentRole === "analytic_advisory") return "analytic_advisory";
	return document.querySelector("#purchase-request-form [name='allocation_department']").value;
}

function codeBudgetGuide(code, department, plannedAmount = 0) {
	const startYear = requestFinancialYearStart();
	const budget = requestData.code_budgets.find((entry) =>
		entry.department === department
		&& entry.coa_code === code
		&& Number(entry.financial_year_start) === startYear
	);
	const reportMonth = document.querySelector("#purchase-request-form [name='report_month']").value;
	const monthlyBudget = requestData.monthly_code_budgets.find((entry) =>
		entry.department === department
		&& entry.coa_code === code
		&& entry.month_start.slice(0, 7) === reportMonth
	);
	const guides = [];
	if (budget) {
		const remaining = Number(budget.remaining_amount) || 0;
		guides.push(`FY ${financialYearLabel(startYear)} remaining: ${money(remaining)}`);
	} else {
		guides.push(`FY ${financialYearLabel(startYear)} annual amount not entered`);
	}
	if (monthlyBudget) {
		const remaining = Number(monthlyBudget.remaining_amount) || 0;
		guides.push(`Monthly allocation: ${money(monthlyBudget.monthly_amount)} · Available: ${money(remaining)} · After this line: ${money(remaining - plannedAmount)}`);
	} else if (reportMonth) {
		guides.push("No monthly allocation entered for this code");
	}
	return guides.join(" · ");
}

function refreshRequestBudgetGuides() {
	const department = requestDepartmentForBudgetGuide();
	document.querySelectorAll("#request-code-lines .request-code-row").forEach((row) => {
		const guide = row.querySelector(".request-code-budget-guide");
		if (guide) guide.textContent = codeBudgetGuide(row.dataset.requestCoaCode, department);
	});
}

function renderAnnualCodeBudgets(budgets) {
	const container = document.querySelector("#annual-code-budget-list");
	container.replaceChildren();
	if (!budgets.length) {
		const row = document.createElement("tr");
		const cell = addTextElement(row, "td", "empty-state", "Accounts has not entered any annual code budgets yet.");
		cell.colSpan = 6;
		container.append(row);
		return;
	}
	budgets.forEach((budget) => {
		const row = document.createElement("tr");
		addTextElement(row, "td", "", allocationDepartmentLabel(budget.department));
		addTextElement(row, "td", "", financialYearLabel(budget.financial_year_start));
		addTextElement(row, "td", "request-code-cell", budget.coa_code);
		addTextElement(row, "td", "", budget.coa_name);
		addTextElement(row, "td", "amount-column", money(budget.annual_amount));
		addTextElement(row, "td", "amount-column", money(budget.remaining_amount));
		container.append(row);
	});
}

function allocationBudgetMonth() {
	const periodStart = document.querySelector("#allocation-form [name='period_start']").value;
	return /^\d{4}-\d{2}-\d{2}$/.test(periodStart) ? `${periodStart.slice(0, 7)}-01` : "";
}

function renderAllocationCodeLine(account, amount = "") {
	const row = document.createElement("tr");
	row.className = "allocation-code-row";
	row.dataset.allocationCoaCode = account.code;
	row.dataset.allocationCoaName = account.name;
	addTextElement(row, "td", "request-code-cell", account.code);
	addTextElement(row, "td", "", account.name);
	const amountCell = document.createElement("td");
	amountCell.className = "amount-column";
	const amountInput = document.createElement("input");
	amountInput.type = "number";
	amountInput.min = "0";
	amountInput.step = "0.01";
	amountInput.placeholder = "0.00";
	amountInput.value = amount;
	amountInput.dataset.allocationAmount = "true";
	amountInput.setAttribute("aria-label", `Monthly amount for ${account.name}`);
	amountInput.addEventListener("input", updateAllocationCodeTotal);
	amountCell.append(amountInput);
	row.append(amountCell);
	const actionCell = document.createElement("td");
	const removeButton = addTextElement(actionCell, "button", "request-code-remove", "Remove");
	removeButton.type = "button";
	removeButton.dataset.removeAllocationCode = "true";
	removeButton.setAttribute("aria-label", `Remove ${account.code} ${account.name}`);
	row.append(actionCell);
	return row;
}

function renderAllocationCodeLines(lines = monthlyCodeBudgetAccounts) {
	const container = document.querySelector("#allocation-code-lines");
	container.replaceChildren();
	lines.forEach((line) => {
		const account = coaAccounts.find((item) => item.code === line.coa_code || item.code === line.code)
			|| { code: line.coa_code || line.code, name: line.coa_name || line.name };
		const row = renderAllocationCodeLine(account, line.monthly_amount ?? line.amount ?? "");
		container.append(row);
	});
	if (!lines.length) {
		const row = document.createElement("tr");
		const cell = addTextElement(row, "td", "empty-state", "Add one or more account-code lines.");
		cell.colSpan = 4;
		container.append(row);
	}
	updateAllocationCodeTotal();
}

function fillAllocationCodeLines() {
	const department = document.querySelector("#allocation-form [name='department']").value;
	const monthStart = allocationBudgetMonth();
	const savedBudgets = requestData.monthly_code_budgets.filter((budget) =>
		budget.department === department && budget.month_start === monthStart
	);
	if (savedBudgets.length) {
		renderAllocationCodeLines(savedBudgets);
	} else {
		renderAllocationCodeLines();
	}
	selectedAllocationCoaAccount = null;
	document.querySelector("#add-allocation-code").disabled = true;
	document.querySelector("#allocation-selected-code").textContent = "Select a suggestion to add an allocation line.";
	renderAllocationCoaSuggestions(document.querySelector("#allocation-coa-search").value.trim());
}

function updateAllocationCodeTotal() {
	const total = [...document.querySelectorAll("#allocation-code-lines [data-allocation-amount]")]
		.reduce((sum, input) => sum + (Number(input.value) || 0), 0);
	document.querySelector("#allocation-code-total").textContent = `Monthly allocation total: ${money(total)}`;
}

function renderAllocationCoaSuggestions(query) {
	const container = document.querySelector("#allocation-coa-results");
	container.replaceChildren();
	const matches = query ? findCoaAccounts(query) : monthlyCodeBudgetAccounts
		.map((account) => coaAccounts.find((item) => item.code === account.code))
		.filter(Boolean);
	const preferredCodes = new Set(monthlyCodeBudgetAccounts.map((account) => account.code));
	const orderedMatches = [
		...matches.filter((account) => preferredCodes.has(account.code)),
		...matches.filter((account) => !preferredCodes.has(account.code))
	];
	if (!orderedMatches.length) {
		addTextElement(container, "p", "empty-state", "No account code matches this search. Try another term.");
		return;
	}
	orderedMatches.forEach((account) => {
		const option = document.createElement("button");
		option.type = "button";
		option.className = "request-code-option";
		option.dataset.allocationCoaCode = account.code;
		addTextElement(option, "strong", "", account.code);
		addTextElement(option, "span", "", account.name);
		container.append(option);
	});
}

function renderMonthlyCodeBudgets(budgets) {
	const container = document.querySelector("#monthly-code-budget-list");
	container.replaceChildren();
	if (!budgets.length) {
		const row = document.createElement("tr");
		const cell = addTextElement(row, "td", "empty-state", "Accounts has not uploaded a monthly code allocation yet.");
		cell.colSpan = 7;
		container.append(row);
		return;
	}
	budgets.forEach((budget) => {
		const row = document.createElement("tr");
		addTextElement(row, "td", "", allocationDepartmentLabel(budget.department));
		addTextElement(row, "td", "", monthlyReportLabel(budget.month_start.slice(0, 7)));
		addTextElement(row, "td", "request-code-cell", budget.coa_code);
		addTextElement(row, "td", "", budget.coa_name);
		addTextElement(row, "td", "amount-column", money(budget.monthly_amount));
		addTextElement(row, "td", "amount-column", money(budget.committed_amount));
		addTextElement(row, "td", "amount-column", money(budget.remaining_amount));
		container.append(row);
	});
}

function fillAnnualCodeBudgetAmount() {
	const form = document.querySelector("#annual-code-budget-form");
	const match = requestData.code_budgets.find((budget) =>
		budget.department === form.elements.department.value
		&& Number(budget.financial_year_start) === Number(form.elements.financial_year_start.value)
		&& budget.coa_code === form.elements.coa_code.value
	);
	form.elements.annual_amount.value = match ? match.annual_amount : "";
}

function renderRequestCodeSuggestions(query) {
	const results = document.querySelector("#request-coa-results");
	results.replaceChildren();
	if (!query) {
		addTextElement(results, "p", "empty-state", "Search for a code, select a suggestion, then add it to the request table.");
		return;
	}
	const matches = findCoaAccounts(query);
	if (!matches.length) {
		addTextElement(results, "p", "empty-state", "No account code matches this search. Ask Accounts to help classify it before submitting.");
		return;
	}
	matches.forEach((account) => {
		const button = document.createElement("button");
		button.type = "button";
		button.className = "request-code-option";
		button.dataset.requestCoaCode = account.code;
		addTextElement(button, "strong", "", account.code);
		addTextElement(button, "span", "", account.name);
		addTextElement(button, "span", "request-code-budget-guide", codeBudgetGuide(account.code, requestDepartmentForBudgetGuide()));
		results.append(button);
	});
}

document.querySelector("#request-coa-search").addEventListener("input", (event) => {
	selectedRequestCoaAccount = null;
	document.querySelector("#add-request-code").disabled = true;
	document.querySelector("#request-selected-code").textContent = "Select a suggestion, then add it to the request.";
	renderRequestCodeSuggestions(event.currentTarget.value.trim());
});

document.querySelector("#request-coa-results").addEventListener("click", (event) => {
	const button = event.target.closest("[data-request-coa-code]");
	if (!button) return;
	const account = coaAccounts.find((item) => item.code === button.dataset.requestCoaCode);
	if (!account) return;
	selectedRequestCoaAccount = account;
	document.querySelector("#add-request-code").disabled = false;
	document.querySelector("#request-selected-code").textContent = `${account.code} — ${account.name}. ${codeBudgetGuide(account.code, requestDepartmentForBudgetGuide())}`;
});

function createRequestCodeRow(account) {
	const row = document.createElement("tr");
	row.className = "request-code-row";
	row.dataset.requestCoaCode = account.code;
	row.dataset.requestCoaName = account.name;
	addTextElement(row, "td", "request-code-cell", account.code);
	const descriptionCell = document.createElement("td");
	addTextElement(descriptionCell, "span", "", account.name);
	addTextElement(descriptionCell, "small", "request-code-budget-guide", codeBudgetGuide(account.code, requestDepartmentForBudgetGuide()));
	row.append(descriptionCell);

	const purposeCell = document.createElement("td");
	const purposeInput = document.createElement("textarea");
	purposeInput.rows = 2;
	purposeInput.maxLength = 1000;
	purposeInput.required = true;
	purposeInput.dataset.requestPurpose = "true";
	purposeInput.setAttribute("aria-label", `${account.name} purpose and justification`);
	purposeInput.placeholder = "Purpose / justification";
	purposeCell.append(purposeInput);
	row.append(purposeCell);

	for (let week = 1; week <= 5; week++) {
		const cell = document.createElement("td");
		const amountInput = document.createElement("input");
		amountInput.type = "number";
		amountInput.min = "0";
		amountInput.step = "0.01";
		amountInput.placeholder = "0.00";
		amountInput.dataset.weekAmount = String(week);
		amountInput.setAttribute("aria-label", `${account.code} week ${week} amount in JMD`);
		amountInput.addEventListener("input", updateRequestMonthlyTotal);
		cell.append(amountInput);
		row.append(cell);
	}

	const totalCell = addTextElement(row, "td", "request-code-line-total", money(0));
	totalCell.dataset.requestLineTotal = "true";
	const actionCell = document.createElement("td");
	const removeButton = addTextElement(actionCell, "button", "request-code-remove", "Remove");
	removeButton.type = "button";
	removeButton.dataset.removeRequestCode = "true";
	removeButton.setAttribute("aria-label", `Remove ${account.code} ${account.name}`);
	row.append(actionCell);
	return row;
}

function renderEmptyRequestCodeLines() {
	const row = document.createElement("tr");
	const cell = addTextElement(row, "td", "empty-state", "Search for a code and add one or more lines to compile your request.");
	cell.colSpan = 10;
	document.querySelector("#request-code-lines").replaceChildren(row);
}

function resetRequestCodeComposer(clearLines = false) {
	selectedRequestCoaAccount = null;
	document.querySelector("#request-coa-search").value = "";
	document.querySelector("#add-request-code").disabled = true;
	document.querySelector("#request-selected-code").textContent = "Select a suggestion, then add it to the request.";
	if (clearLines) renderEmptyRequestCodeLines();
	renderRequestCodeSuggestions("");
	updateRequestMonthlyTotal();
}

document.querySelector("#add-request-code").addEventListener("click", () => {
	if (!selectedRequestCoaAccount) {
		setRequestsMessage("Select an account-code suggestion before adding it.", true);
		return;
	}
	const lines = document.querySelector("#request-code-lines");
	const duplicate = [...lines.querySelectorAll(".request-code-row")]
		.some((row) => row.dataset.requestCoaCode === selectedRequestCoaAccount.code);
	if (duplicate) {
		setRequestsMessage("That account code is already in this request. Enter its amounts in the existing row.", true);
		return;
	}
	if (lines.querySelectorAll(".request-code-row").length >= maxRequestCodeLines) {
		setRequestsMessage(`A request can include up to ${maxRequestCodeLines} account codes. Submit another request for additional codes.`, true);
		return;
	}
	if (!lines.querySelector(".request-code-row")) lines.replaceChildren();
	lines.append(createRequestCodeRow(selectedRequestCoaAccount));
	setRequestsMessage("");
	resetRequestCodeComposer();
});

document.querySelector("#request-code-lines").addEventListener("click", (event) => {
	const button = event.target.closest("[data-remove-request-code]");
	if (!button) return;
	button.closest(".request-code-row").remove();
	if (!document.querySelector("#request-code-lines .request-code-row")) renderEmptyRequestCodeLines();
	updateRequestMonthlyTotal();
});

function updateRequestMonthlyTotal() {
	let total = 0;
	document.querySelectorAll("#request-code-lines .request-code-row").forEach((row) => {
		const lineTotal = [...row.querySelectorAll("[data-week-amount]")]
			.reduce((sum, input) => sum + (Number(input.value) || 0), 0);
		total += lineTotal;
		row.querySelector("[data-request-line-total]").textContent = money(lineTotal);
		const guide = row.querySelector(".request-code-budget-guide");
		if (guide) guide.textContent = codeBudgetGuide(row.dataset.requestCoaCode, requestDepartmentForBudgetGuide(), lineTotal);
	});
	document.querySelector("#request-monthly-total").textContent = `Combined request total: ${money(total)}`;
}

document.querySelector("#allocation-coa-search").addEventListener("input", (event) => {
	selectedAllocationCoaAccount = null;
	document.querySelector("#add-allocation-code").disabled = true;
	document.querySelector("#allocation-selected-code").textContent = "Select a suggestion to add an allocation line.";
	renderAllocationCoaSuggestions(event.currentTarget.value.trim());
});

document.querySelector("#allocation-coa-results").addEventListener("click", (event) => {
	const button = event.target.closest("[data-allocation-coa-code]");
	if (!button) return;
	const account = coaAccounts.find((item) => item.code === button.dataset.allocationCoaCode);
	if (!account) return;
	selectedAllocationCoaAccount = account;
	document.querySelector("#add-allocation-code").disabled = false;
	document.querySelector("#allocation-selected-code").textContent = `${account.code} — ${account.name}`;
});

document.querySelector("#add-allocation-code").addEventListener("click", () => {
	if (!selectedAllocationCoaAccount) {
		setRequestsMessage("Select an account-code suggestion before adding it.", true);
		return;
	}
	const lines = document.querySelector("#allocation-code-lines");
	if ([...lines.querySelectorAll(".allocation-code-row")].some((row) => row.dataset.allocationCoaCode === selectedAllocationCoaAccount.code)) {
		setRequestsMessage("That account code is already in this monthly allocation.", true);
		return;
	}
	if (lines.querySelectorAll(".allocation-code-row").length >= maxRequestCodeLines) {
		setRequestsMessage(`A monthly allocation can include up to ${maxRequestCodeLines} account codes.`, true);
		return;
	}
	if (!lines.querySelector(".allocation-code-row")) lines.replaceChildren();
	lines.append(renderAllocationCodeLine(selectedAllocationCoaAccount));
	setRequestsMessage("");
	document.querySelector("#allocation-coa-search").value = "";
	selectedAllocationCoaAccount = null;
	document.querySelector("#add-allocation-code").disabled = true;
	document.querySelector("#allocation-selected-code").textContent = "Select a suggestion to add an allocation line.";
	renderAllocationCoaSuggestions("");
	updateAllocationCodeTotal();
});

document.querySelector("#allocation-code-lines").addEventListener("click", (event) => {
	const button = event.target.closest("[data-remove-allocation-code]");
	if (!button) return;
	button.closest(".allocation-code-row").remove();
	if (!document.querySelector("#allocation-code-lines .allocation-code-row")) {
		const row = document.createElement("tr");
		const cell = addTextElement(row, "td", "empty-state", "Add one or more account-code lines.");
		cell.colSpan = 4;
		document.querySelector("#allocation-code-lines").append(row);
	}
	updateAllocationCodeTotal();
});

document.querySelectorAll("#allocation-form [name='department'], #allocation-form [name='period_start']").forEach((input) => {
	input.addEventListener("change", fillAllocationCodeLines);
});

document.querySelector("#allocation-form").addEventListener("submit", async (event) => {
	event.preventDefault();
	const form = event.currentTarget;
	const submitButton = form.querySelector("[type='submit']");
	const periodStart = form.elements.period_start.value;
	const periodEnd = form.elements.period_end.value;
	if (periodStart.slice(0, 7) !== periodEnd.slice(0, 7)) {
		setRequestsMessage("A monthly code allocation must have a start and end date in the same month.", true);
		return;
	}
	const codeBudgets = [...form.querySelectorAll(".allocation-code-row")].map((row) => ({
		coa_code: row.dataset.allocationCoaCode,
		coa_name: row.dataset.allocationCoaName,
		amount: row.querySelector("[data-allocation-amount]").value || "0"
	}));
	if (!codeBudgets.length) {
		setRequestsMessage("Add at least one account-code line before saving the allocation.", true);
		return;
	}
	if (!codeBudgets.some((line) => Number(line.amount) > 0)) {
		setRequestsMessage("Enter an amount for at least one account-code line before saving.", true);
		return;
	}
	const allocation = {
		department: form.elements.department.value,
		period_start: periodStart,
		period_end: periodEnd,
		code_budgets: codeBudgets
	};
	submitButton.disabled = true;
	setRequestsMessage("Saving monthly department allocation...");
	try {
		await apiRequest("allocation-management", { method: "POST", body: allocation });
		try {
			await refreshWorkspaceData();
			setRequestsMessage("Monthly department allocation saved.");
		} catch (error) {
			setRequestsMessage(`The allocation was saved, but the workspace could not refresh: ${error.message}`, true);
		}
	} catch (error) {
		setRequestsMessage(error.message || "Could not save this monthly allocation.", true);
	} finally {
		submitButton.disabled = false;
	}
});

document.querySelector("#annual-code-budget-form").addEventListener("submit", async (event) => {
	event.preventDefault();
	const form = event.currentTarget;
	const submitButton = form.querySelector("[type='submit']");
	const budget = Object.fromEntries(new FormData(form));
	const account = coaAccounts.find((item) => item.code === budget.coa_code);
	if (!account) {
		setRequestsMessage("Select a valid Chart of Accounts entry before saving the annual amount.", true);
		return;
	}
	submitButton.disabled = true;
	setRequestsMessage("Saving annual account-code budget...");
	try {
		await apiRequest("code-budget-management", {
			method: "POST",
			body: { ...budget, coa_name: account.name }
		});
		setRequestsMessage("Annual account-code budget saved.");
		try {
			await refreshWorkspaceData();
		} catch (error) {
			setRequestsMessage(`The annual budget was saved, but the budget list could not refresh: ${error.message}`, true);
		}
	} catch (error) {
		setRequestsMessage(error.message || "Could not save this annual account-code budget.", true);
	} finally {
		submitButton.disabled = false;
	}
});

document.querySelectorAll("#annual-code-budget-form [name='department'], #annual-code-budget-form [name='financial_year_start'], #annual-code-budget-form [name='coa_code']").forEach((input) => {
	input.addEventListener("change", fillAnnualCodeBudgetAmount);
});

document.querySelector("#purchase-request-form [name='allocation_department']").addEventListener("change", () => {
	renderRequestCodeSuggestions(document.querySelector("#request-coa-search").value.trim());
	refreshRequestBudgetGuides();
});

document.querySelector("#purchase-request-form [name='report_month']").addEventListener("input", () => {
	renderRequestCodeSuggestions(document.querySelector("#request-coa-search").value.trim());
	refreshRequestBudgetGuides();
});

document.querySelector("#purchase-request-form").addEventListener("submit", async (event) => {
	event.preventDefault();
	const form = event.currentTarget;
	const submitButton = form.querySelector("[type='submit']");
	const lineRows = [...document.querySelectorAll("#request-code-lines .request-code-row")];
	if (!lineRows.length) {
		setRequestsMessage("Add at least one account-code line before submitting.", true);
		return;
	}
	const requests = lineRows.map((row) => {
		const request = {
			coa_code: row.dataset.requestCoaCode,
			coa_name: row.dataset.requestCoaName,
			item_name: row.dataset.requestCoaName,
			purpose: row.querySelector("[data-request-purpose]").value.trim()
		};
		for (let week = 1; week <= 5; week++) {
			request[`week_${week}_amount`] = row.querySelector(`[data-week-amount='${week}']`).value || "0";
		}
		return request;
	});
	const missingAmounts = requests.find((request) => {
		const total = [1, 2, 3, 4, 5].reduce((sum, week) => sum + (Number(request[`week_${week}_amount`]) || 0), 0);
		return !(total > 0);
	});
	if (missingAmounts) {
		setRequestsMessage(`Enter an amount for at least one week for code ${missingAmounts.coa_code}.`, true);
		return;
	}
	const body = {
		operation: "submit-batch",
		allocation_department: form.elements.allocation_department.value,
		report_month: form.elements.report_month.value,
		requested_for: form.elements.requested_for.value,
		is_early_request: form.elements.is_early_request.checked,
		requests
	};
	submitButton.disabled = true;
	setRequestsMessage(`Submitting ${requests.length} code ${requests.length === 1 ? "request" : "requests"} for review...`);
	try {
		const result = await apiRequest("request-actions", { method: "POST", body });
		if (!Array.isArray(result.ids) || result.ids.length !== requests.length) {
			throw new Error("The server did not confirm every request line.");
		}
		const allocationDepartment = form.elements.allocation_department.value;
		form.reset();
		form.elements.allocation_department.value = allocationDepartment;
		form.elements.report_month.value = todayInput.slice(0, 7);
		form.elements.requested_for.value = todayInput;
		resetRequestCodeComposer(true);
		setRequestsMessage(`${result.ids.length} code ${result.ids.length === 1 ? "request was" : "requests were"} submitted for review.`);
		try {
			await refreshWorkspaceData();
		} catch (error) {
			setRequestsMessage(`The requests were submitted, but the list could not refresh: ${error.message}`, true);
		}
	} catch (error) {
		setRequestsMessage(error.message || "Could not submit these requests.", true);
	} finally {
		submitButton.disabled = false;
	}
});

function reportMessage(message, isError = false) {
	const element = document.querySelector("#monthly-report-message");
	element.textContent = message;
	element.hidden = !message;
	element.classList.toggle("is-error", isError);
}

function xmlEscape(value) {
	return String(value ?? "")
		.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, "")
		.replaceAll("&", "&amp;")
		.replaceAll("<", "&lt;")
		.replaceAll(">", "&gt;")
		.replaceAll('"', "&quot;")
		.replaceAll("'", "&apos;");
}

function spreadsheetCell(value, style = "", formula = "") {
	const type = typeof value === "number" ? "Number" : "String";
	const styleAttribute = style ? ` ss:StyleID="${style}"` : "";
	const formulaAttribute = formula ? ` ss:Formula="${xmlEscape(formula)}"` : "";
	return `<Cell${styleAttribute}${formulaAttribute}><Data ss:Type="${type}">${xmlEscape(value)}</Data></Cell>`;
}

function spreadsheetRow(cells) {
	return `<Row>${cells.join("")}</Row>`;
}

function spreadsheetMergedRow(value, style, mergeAcross = 14) {
	return `<Row><Cell ss:StyleID="${style}" ss:MergeAcross="${mergeAcross}"><Data ss:Type="String">${xmlEscape(value)}</Data></Cell></Row>`;
}

function monthlyReportLabel(month) {
	const monthDate = new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1, 1);
	return new Intl.DateTimeFormat("en-JM", { month: "long", year: "numeric" }).format(monthDate);
}

function groupMonthlyReportRequests(requests, budgets = [], yearToDate = []) {
	const groups = [
		{ department: "hr", label: "HR & IT", worksheet: "HR & IT", codes: new Map() },
		{ department: "analytic_advisory", label: "Analytic & Advisory & DGC", worksheet: "Analytic & Advisory", codes: new Map() }
	];
	const groupsByDepartment = new Map(groups.map((group) => [group.department, group]));
	groups.forEach((group) => {
		coaAccounts.forEach((account) => {
			group.codes.set(account.code, {
				code: account.code,
				name: account.name,
				annualCents: null,
				yearToDateCents: 0,
				weeks: [0, 0, 0, 0, 0],
				comments: []
			});
		});
	});
	budgets.forEach((budget) => {
		const group = groupsByDepartment.get(budget.department);
		if (!group) return;
		const code = String(budget.coa_code || "").trim();
		let entry = group.codes.get(code);
		if (!entry) {
			entry = { code, name: budget.coa_name || "", annualCents: null, yearToDateCents: 0, weeks: [0, 0, 0, 0, 0], comments: [] };
			group.codes.set(code, entry);
		}
		entry.annualCents = Math.round(Number(budget.annual_amount || 0) * 100);
	});
	yearToDate.forEach((item) => {
		const group = groupsByDepartment.get(item.department);
		if (!group) return;
		const code = String(item.coa_code || "").trim();
		let entry = group.codes.get(code);
		if (!entry) {
			entry = { code, name: item.coa_name || "", annualCents: null, yearToDateCents: 0, weeks: [0, 0, 0, 0, 0], comments: [] };
			group.codes.set(code, entry);
		}
		entry.yearToDateCents = Math.round(Number(item.used_amount || 0) * 100);
	});
	requests.forEach((request) => {
		const group = groupsByDepartment.get(request.allocation_department);
		if (!group) return;
		const code = String(request.coa_code || "").trim();
		let entry = group.codes.get(code);
		if (!entry) {
			entry = { code, name: request.coa_name || "", annualCents: null, yearToDateCents: 0, weeks: [0, 0, 0, 0, 0], comments: [] };
			group.codes.set(code, entry);
		}
		if (!entry.name) entry.name = request.coa_name || "";
		if (request.status !== "rejected") {
			for (let week = 1; week <= 5; week++) {
				entry.weeks[week - 1] += Math.round((Number(request[`week_${week}_amount`]) || 0) * 100);
			}
		}
		entry.comments.push(`${request.purpose || request.item_name} (${String(request.status || "submitted").replaceAll("_", " ")})`);
	});
	return groups.map((group) => ({
		department: group.department,
		label: group.label,
		worksheet: group.worksheet,
		codes: [...group.codes.values()]
			.filter((entry) => entry.comments.length > 0)
			.sort((left, right) => left.code.localeCompare(right.code, undefined, { numeric: true }))
	}));
}

function formattedReportAmount(cents) {
	return new Intl.NumberFormat("en-JM", { minimumFractionDigits: 1, maximumFractionDigits: 5 }).format(cents / 100000);
}

function renderMonthlyReportPreview(month, requests, budgets, yearToDate) {
	const container = document.querySelector("#monthly-report-preview");
	container.replaceChildren();
	const reportDate = new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1, 1);
	const financialYearStart = reportDate.getFullYear() - (reportDate.getMonth() < 3 ? 1 : 0);
	addTextElement(container, "h3", "monthly-report-preview-title", `Departmental requests for ${monthlyReportLabel(month)} · FY ${financialYearLabel(financialYearStart)}`);
	addTextElement(container, "p", "monthly-report-preview-note", "Internal Accounts review only—not the final Ministry of Finance report. All amounts are shown in thousands of Jamaican dollars ($'000). Rejected requests do not reduce the remaining annual balance.");

	const headers = ["Obj", "S1", "S2", "S3", "Account code description", "Annual budget", "Prior year-to-date", "Week 1", "Week 2", "Week 3", "Week 4", "Week 5", "Monthly total", "Remaining after month", "Request details / status"];
	groupMonthlyReportRequests(requests, budgets, yearToDate).forEach((group) => {
		addTextElement(container, "h4", "monthly-report-department-title", group.label);
		const tableWrapper = document.createElement("div");
		tableWrapper.className = "monthly-report-table-wrapper";
		const table = document.createElement("table");
		table.className = "monthly-report-table";
		const thead = document.createElement("thead");
		const headerRow = document.createElement("tr");
		headers.forEach((heading) => addTextElement(headerRow, "th", "", heading));
		thead.append(headerRow);
		table.append(thead);
		const tbody = document.createElement("tbody");
		if (!group.codes.length) {
			const row = document.createElement("tr");
			addTextElement(row, "td", "empty-state", "No requests for this department this month.");
			row.firstElementChild.colSpan = headers.length;
			tbody.append(row);
		}
		group.codes.forEach((entry) => {
			const row = document.createElement("tr");
			const codeParts = entry.code.split(/\s+/);
			const monthlyCents = entry.weeks.reduce((sum, amount) => sum + amount, 0);
			const remainingCents = entry.annualCents === null
				? null
				: entry.annualCents - entry.yearToDateCents - monthlyCents;
			[
				codeParts[0] || "",
				codeParts[1] || "",
				codeParts[2] || "",
				codeParts[3] || "",
				entry.name,
				entry.annualCents === null ? "" : formattedReportAmount(entry.annualCents),
				formattedReportAmount(entry.yearToDateCents),
				...entry.weeks.map(formattedReportAmount),
				formattedReportAmount(monthlyCents),
				remainingCents === null ? "" : formattedReportAmount(remainingCents),
				entry.comments.join("; ")
			].forEach((value) => addTextElement(row, "td", "", value));
			tbody.append(row);
		});
		table.append(tbody);
		tableWrapper.append(table);
		container.append(tableWrapper);
	});
	container.hidden = false;
}

function buildMonthlyReportXml(month, requests, budgets, yearToDate) {
	const monthLabel = monthlyReportLabel(month);
	const reportDate = new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1, 1);
	const financialYearStart = reportDate.getFullYear() - (reportDate.getMonth() < 3 ? 1 : 0);
	const groups = groupMonthlyReportRequests(requests, budgets, yearToDate);
	const headers = ["Obj", "S1", "S2", "S3", "ACCOUNT CODE DESCRIPTION", "Annual budget", "Prior year-to-date", "Week 1", "Week 2", "Week 3", "Week 4", "Week 5", "Monthly Total", "Remaining after month", "Request details / status"];
	const widths = [38, 38, 38, 38, 250, 90, 95, 72, 72, 72, 72, 72, 90, 105, 270];
	const columns = widths.map((width) => `<Column ss:Width="${width}"/>`).join("");
	const worksheetXml = groups.map((group) => {
		const rows = [
			spreadsheetMergedRow(`${group.label.toUpperCase()} ANNUAL CODE BUDGET & MONTHLY REQUESTS`, "Title"),
			spreadsheetMergedRow(`Requests for: ${monthLabel} · Financial year: ${financialYearLabel(financialYearStart)}`, "Title"),
			spreadsheetMergedRow("Internal Accounts review only — not the final Ministry of Finance report. Amounts in thousands of Jamaican dollars ($'000). Remaining balance is annual budget less prior-year-to-date and current-month requests; rejected requests are excluded.", "Note"),
			spreadsheetRow(headers.map((heading) => spreadsheetCell(heading, "Header")))
		];
		if (!group.codes.length) {
			rows.push(spreadsheetMergedRow("No requests for this department this month.", "Note"));
		}
		group.codes.forEach((entry) => {
			const codeParts = entry.code.split(/\s+/);
			const monthlyCents = entry.weeks.reduce((sum, amount) => sum + amount, 0);
			const remainingCents = entry.annualCents === null
				? null
				: entry.annualCents - entry.yearToDateCents - monthlyCents;
			const weeklyCells = entry.weeks.map((amount) => spreadsheetCell(amount / 100000, "Amount"));
			rows.push(spreadsheetRow([
				spreadsheetCell(codeParts[0] || "", "Code"),
				spreadsheetCell(codeParts[1] || "", "Code"),
				spreadsheetCell(codeParts[2] || "", "Code"),
				spreadsheetCell(codeParts[3] || "", "Code"),
				spreadsheetCell(entry.name),
				spreadsheetCell(entry.annualCents === null ? "" : entry.annualCents / 100000, "Amount"),
				spreadsheetCell(entry.yearToDateCents / 100000, "Amount"),
				...weeklyCells,
				spreadsheetCell(monthlyCents / 100000, "Amount", "=SUM(RC[-5]:RC[-1])"),
				spreadsheetCell(remainingCents === null ? "" : remainingCents / 100000, "Amount", '=IF(RC[-8]="","",RC[-8]-RC[-7]-RC[-1])'),
				spreadsheetCell(entry.comments.join("; "))
			]));
		});
		return `<Worksheet ss:Name="${xmlEscape(group.worksheet)}"><Table ss:ExpandedColumnCount="15" ss:ExpandedRowCount="${rows.length}">${columns}${rows.join("")}</Table></Worksheet>`;
	}).join("");
	return `<?xml version="1.0" encoding="UTF-8"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
	<Styles>
		<Style ss:ID="Title"><Font ss:Bold="1" ss:Size="14"/></Style>
		<Style ss:ID="Note"><Font ss:Italic="1" ss:Color="#526174"/></Style>
		<Style ss:ID="Header"><Font ss:Bold="1"/><Interior ss:Color="#DCEDE3" ss:Pattern="Solid"/><Alignment ss:Vertical="Center" ss:WrapText="1"/></Style>
		<Style ss:ID="Section"><Font ss:Bold="1" ss:Color="#FFFFFF"/><Interior ss:Color="#087747" ss:Pattern="Solid"/></Style>
		<Style ss:ID="Code"><NumberFormat ss:Format="@"/></Style>
		<Style ss:ID="Amount"><NumberFormat ss:Format="#,##0.0####"/></Style>
	</Styles>
	${worksheetXml}
</Workbook>`;
}

function downloadMonthlyReport(month, requests, budgets, yearToDate) {
	const xml = buildMonthlyReportXml(month, requests, budgets, yearToDate);
	const blob = new Blob(["\ufeff", xml], { type: "application/vnd.ms-excel;charset=utf-8" });
	const url = URL.createObjectURL(blob);
	const download = document.createElement("a");
	download.href = url;
	download.download = `Departmental budget requests for ${monthlyReportLabel(month)}.xls`;
	download.click();
	window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

document.querySelector("#monthly-report-form [name='month']").addEventListener("input", () => {
	monthlyReportPreview = null;
	document.querySelector("#monthly-report-preview").hidden = true;
	document.querySelector("#monthly-report-download").disabled = true;
	document.querySelector("#monthly-report-print").disabled = true;
	reportMessage("");
});

document.querySelector("#monthly-report-form").addEventListener("submit", async (event) => {
	event.preventDefault();
	if (!canViewMonthlyReport) {
		reportMessage("Your role is not permitted to view the combined request summary.", true);
		return;
	}
	const form = event.currentTarget;
	const month = form.elements.month.value;
	if (!month) {
		reportMessage("Choose the report month.", true);
		return;
	}
	const submitButton = form.querySelector("[type='submit']");
	const monthInput = form.elements.month;
	submitButton.disabled = true;
	monthInput.disabled = true;
	monthlyReportPreview = null;
	document.querySelector("#monthly-report-preview").hidden = true;
	document.querySelector("#monthly-report-download").disabled = true;
	document.querySelector("#monthly-report-print").disabled = true;
	reportMessage("Preparing the combined request summary...");
	try {
		const result = await apiRequest("monthly-report", { query: { month } });
		if (!Array.isArray(result.requests) || !Array.isArray(result.code_budgets) || !Array.isArray(result.year_to_date)) {
			throw new Error("The server returned an invalid departmental budget summary.");
		}
		monthlyReportPreview = {
			month,
			requests: result.requests,
			budgets: result.code_budgets,
			yearToDate: result.year_to_date
		};
		renderMonthlyReportPreview(month, result.requests, result.code_budgets, result.year_to_date);
		document.querySelector("#monthly-report-download").disabled = false;
		document.querySelector("#monthly-report-print").disabled = false;
		reportMessage("HR & IT and Analytic & Advisory & DGC summaries are ready with only the codes requested this month. This is for Accounts' review, not the final Ministry report.");
	} catch (error) {
		reportMessage(`Could not prepare the request summary: ${error.message}`, true);
	} finally {
		submitButton.disabled = false;
		monthInput.disabled = false;
	}
});

document.querySelector("#monthly-report-download").addEventListener("click", () => {
	const month = document.querySelector("#monthly-report-form [name='month']").value;
	if (!monthlyReportPreview || monthlyReportPreview.month !== month) {
		reportMessage("Preview the selected month's requests before downloading the summary.", true);
		return;
	}
	downloadMonthlyReport(month, monthlyReportPreview.requests, monthlyReportPreview.budgets, monthlyReportPreview.yearToDate);
	reportMessage("Departmental request summary downloaded.");
});

document.querySelector("#monthly-report-print").addEventListener("click", () => {
	const month = document.querySelector("#monthly-report-form [name='month']").value;
	if (!monthlyReportPreview || monthlyReportPreview.month !== month) {
		reportMessage("Preview the selected month's requests before printing the summary.", true);
		return;
	}
	document.body.classList.add("print-monthly-report");
	try {
		window.print();
	} finally {
		document.body.classList.remove("print-monthly-report");
	}
});

document.querySelector("#requests-list").addEventListener("click", async (event) => {
	const button = event.target.closest("[data-request-operation]");
	if (!button) return;
	const operation = button.dataset.requestOperation;
	const decision = button.dataset.requestDecision;
	let note = "";
	if (button.dataset.noteRequired === "true") {
		const prompt = operation === "accounts-payment"
			? "Enter the payment, voucher, or procurement reference:"
			: decision === "needs_funding"
				? "Describe the additional funding needed:"
				: "Enter a reason for this review decision:";
		note = window.prompt(prompt);
		if (note === null) return;
		if (!note.trim()) {
			setRequestsMessage("A note is required for this decision.", true);
			return;
		}
	}
	button.disabled = true;
	setRequestsMessage("Saving review decision...");
	try {
		const body = { operation, decision, request_id: button.dataset.requestId };
		if (operation === "accounts-payment") body.payment_reference = note.trim();
		else body.note = note;
		await apiRequest("request-actions", {
			method: "POST",
			body
		});
		setRequestsMessage("Review decision saved.");
		await refreshWorkspaceData();
	} catch (error) {
		setRequestsMessage(error.message || "Could not save this review decision.", true);
	} finally {
		button.disabled = false;
	}
});

document.querySelector("#delegation-toggle").addEventListener("click", async () => {
	const active = !requestData.delegation.active;
	const button = document.querySelector("#delegation-toggle");
	button.disabled = true;
	try {
		await apiRequest("approval-delegation", { method: "POST", body: { active } });
		await refreshWorkspaceData();
		setRequestsMessage(active ? "Alternate approval activated." : "Alternate approval deactivated.");
	} catch (error) {
		setRequestsMessage(error.message || "Could not update alternate approval.", true);
	} finally {
		button.disabled = false;
	}
});

function renderDashboard() {
	const { accounts, transactions, budgets } = financeData;
	const now = new Date();
	const monthName = new Intl.DateTimeFormat("en-JM", { month: "long", year: "numeric" }).format(now);
	const currentMonthKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
	const currentMonthTransactions = transactions.filter((transaction) => {
		const date = new Date(`${transaction.transaction_date}T00:00:00`);
		return date.getFullYear() === now.getFullYear() && date.getMonth() === now.getMonth() && transaction.status === "completed";
	});
	const monthlyIncome = currentMonthTransactions.filter((item) => item.entry_type === "income").reduce((sum, item) => sum + Number(item.amount), 0);
	const monthlyExpenses = currentMonthTransactions.filter((item) => item.entry_type === "expense").reduce((sum, item) => sum + Number(item.amount), 0);
	const monthlyCashExpenses = financeData.petty_cash
		.filter((entry) => entry.entry_type === "expense" && entry.transaction_date.startsWith(currentMonthKey))
		.reduce((sum, entry) => sum + Number(entry.amount), 0);
	const pendingTransactions = transactions.filter((item) => item.status === "pending");
	const pendingRequests = requestData.requests.filter((request) =>
		["hr_review", "early_accounts_review", "accounts_review", "dgc_approval", "needs_funding"].includes(request.status)
	);
	const accountBalances = new Map(accounts.map((account) => [account.id, Number(account.opening_balance)]));
	transactions.filter((item) => item.status === "completed").forEach((item) => {
		const balance = accountBalances.get(item.account_id) || 0;
		accountBalances.set(item.account_id, balance + (item.entry_type === "income" ? 1 : -1) * Number(item.amount));
	});
	const cashPosition = [...accountBalances.values()].reduce((sum, balance) => sum + balance, 0);
	const today = localDateInput(now);
	const activeAllocations = requestData.allocations.filter((allocation) =>
		allocation.period_start <= today && allocation.period_end >= today
	);
	const availableAllocation = activeAllocations.reduce((sum, allocation) => sum + Number(allocation.available_amount), 0);

	document.querySelector("#metric-cash").textContent = money(cashPosition);
	document.querySelector("#metric-income").textContent = money(monthlyIncome);
	document.querySelector("#metric-expenses").textContent = money(monthlyExpenses);
	document.querySelector("#metric-cash-expenses").textContent = money(monthlyCashExpenses);
	document.querySelector("#metric-pending").textContent = String(pendingTransactions.length + pendingRequests.length);
	document.querySelector("#metric-pending-detail").textContent = `${pendingRequests.length} requests · ${pendingTransactions.length} transactions`;
	document.querySelector("#metric-allocation-available").textContent = currentRole === "member" ? "—" : money(availableAllocation);
	document.querySelector("#metric-allocation-detail").textContent = currentRole === "member"
		? "Allocation balances are restricted"
		: `${activeAllocations.length} active department allocation${activeAllocations.length === 1 ? "" : "s"}`;
	document.querySelector("#metric-month-income").textContent = monthName;
	document.querySelector("#metric-month-expenses").textContent = monthName;
	document.querySelector("#metric-month-cash-expenses").textContent = monthName;

	renderAccounts(accounts, accountBalances);
	renderTransactions(transactions, accounts, financeData.petty_cash);
	renderBudgets(budgets, transactions);
	renderPending(pendingTransactions, accounts, pendingRequests);
	renderRecentActivity(transactions, financeData.petty_cash, requestData.requests, accounts);
	renderCashflow(transactions, now);
	populateAccountOptions(accounts);
	renderPettyCash(financeData.petty_cash);
}

function renderPettyCash(entries) {
	if (!Array.isArray(entries)) entries = [];
	const balance = entries.reduce((total, entry) => {
		const amount = Number(entry.amount);
		return total + (entry.entry_type === "replenishment" ? amount : -amount);
	}, 0);
	document.querySelector("#petty-cash-balance").textContent = money(balance);

	const container = document.querySelector("#petty-cash-list");
	container.replaceChildren();
	if (!entries.length) {
		const row = document.createElement("tr");
		const cell = addTextElement(row, "td", "empty-state", "No petty-cash activity yet.");
		cell.colSpan = 5;
		container.append(row);
		return;
	}

	entries.forEach((entry) => {
		const row = document.createElement("tr");
		addTextElement(row, "td", "", new Date(`${entry.transaction_date}T00:00:00`).toLocaleDateString("en-JM", { day: "2-digit", month: "short", year: "numeric" }));
		addTextElement(row, "td", "", entry.entry_type === "replenishment" ? "Cash added" : "Cash expense");
		addTextElement(row, "td", "", entry.description);
		addTextElement(row, "td", "", entry.created_by_name);
		addTextElement(row, "td", `amount-column ${entry.entry_type === "replenishment" ? "amount-positive" : ""}`, `${entry.entry_type === "replenishment" ? "+" : "−"}${money(entry.amount)}`);
		container.append(row);
	});
}

function renderAccounts(accounts, accountBalances) {
	const container = document.querySelector("#account-list");
	container.replaceChildren();
	if (!accounts.length) {
		renderEmptyState(container, "No accounts yet. Add an account to begin.");
		return;
	}
	const iconClasses = ["account-blue", "account-green", "account-orange"];
	accounts.forEach((account, index) => {
		const row = document.createElement("div");
		row.className = "account-row";
		const icon = addTextElement(row, "span", `account-icon ${iconClasses[index % iconClasses.length]}`, account.name.slice(0, 1).toUpperCase());
		icon.setAttribute("aria-hidden", "true");
		const name = document.createElement("span");
		name.className = "account-name";
		addTextElement(name, "strong", "", account.name);
		addTextElement(name, "small", "", account.institution || account.account_type);
		row.append(name);
		addTextElement(row, "strong", "account-amount", money(accountBalances.get(account.id)));
		container.append(row);
	});
}

function renderTransactions(transactions, accounts, pettyCashEntries = []) {
	const container = document.querySelector("#transaction-list");
	container.replaceChildren();
	const accountsById = new Map(accounts.map((account) => [account.id, account]));
	const activities = [
		...transactions.map((transaction) => ({
			...transaction,
			activity_type: "transaction",
			sort_date: transaction.transaction_date
		})),
		...pettyCashEntries.map((entry) => ({
			...entry,
			activity_type: "petty_cash",
			category: entry.entry_type === "replenishment" ? "Cash replenishment" : "Cash expense",
			status: "recorded",
			account_name: "Petty cash",
			sort_date: entry.transaction_date
		}))
	].sort((left, right) => Date.parse(right.sort_date) - Date.parse(left.sort_date));
	if (!activities.length) {
		const row = document.createElement("tr");
		const cell = addTextElement(row, "td", "empty-state", "No transactions or petty-cash activity yet.");
		cell.colSpan = 5;
		container.append(row);
		return;
	}
	activities.slice(0, 10).forEach((transaction) => {
		const row = document.createElement("tr");
		row.className = "transaction-row";
		const positiveAmount = transaction.entry_type === "income" || transaction.entry_type === "replenishment";
		const descriptionCell = document.createElement("td");
		addTextElement(descriptionCell, "span", `transaction-mark ${positiveAmount ? "income-mark" : "expense-mark"}`, positiveAmount ? "↓" : "↑");
		const title = document.createElement("span");
		title.className = "transaction-title";
		addTextElement(title, "strong", "", transaction.description);
		addTextElement(title, "small", "", transaction.account_name || accountsById.get(transaction.account_id)?.name || "Finance account");
		descriptionCell.append(title);
		row.append(descriptionCell);
		const categoryCell = document.createElement("td");
		addTextElement(categoryCell, "span", "", transaction.category);
		row.append(categoryCell);
		const dateCell = document.createElement("td");
		addTextElement(dateCell, "span", "", new Date(`${transaction.transaction_date}T00:00:00`).toLocaleDateString("en-JM", { day: "2-digit", month: "short", year: "numeric" }));
		row.append(dateCell);
		const statusCell = document.createElement("td");
		const isCompleted = ["completed", "recorded"].includes(transaction.status);
		addTextElement(statusCell, "span", `status-pill ${isCompleted ? "status-paid" : "status-pending"}`, isCompleted ? (transaction.status === "recorded" ? "Recorded" : "Completed") : "Pending");
		row.append(statusCell);
		addTextElement(row, "td", `amount-column ${positiveAmount ? "amount-positive" : ""}`, `${positiveAmount ? "+" : "−"}${money(transaction.amount)}`);
		container.append(row);
	});
}

function renderRecentActivity(transactions, pettyCashEntries, requests, accounts) {
	const container = document.querySelector("#recent-activity-list");
	container.replaceChildren();
	const accountsById = new Map(accounts.map((account) => [account.id, account]));
	const activities = [
		...transactions.map((transaction) => ({
			date: transaction.transaction_date,
			sortDate: transaction.created_at || transaction.transaction_date,
			label: transaction.description,
			detail: `${transaction.category} · ${accountsById.get(transaction.account_id)?.name || "Finance account"}`,
			status: transaction.status === "completed" ? "Completed" : "Pending",
			amount: Number(transaction.amount),
			positive: transaction.entry_type === "income"
		})),
		...pettyCashEntries.map((entry) => ({
			date: entry.transaction_date,
			sortDate: entry.created_at || entry.transaction_date,
			label: entry.description,
			detail: entry.entry_type === "replenishment" ? "Petty cash replenishment" : "Petty cash expense",
			status: "Recorded",
			amount: Number(entry.amount),
			positive: entry.entry_type === "replenishment"
		})),
		...requests.map((request) => ({
			date: request.created_at || request.requested_for,
			sortDate: request.created_at || request.requested_for,
			label: request.item_name,
			detail: `Purchase request · ${request.requester_name || "You"}`,
			status: requestStatusLabel(request.status),
			amount: Number(request.amount),
			positive: false,
			isRequest: true
		}))
	].sort((left, right) => Date.parse(right.sortDate) - Date.parse(left.sortDate));
	if (!activities.length) {
		const row = document.createElement("tr");
		const cell = addTextElement(row, "td", "empty-state", "No finance activity yet.");
		cell.colSpan = 4;
		container.append(row);
		return;
	}
	activities.slice(0, 8).forEach((activity) => {
		const row = document.createElement("tr");
		const date = new Date(`${String(activity.date).slice(0, 10)}T00:00:00`);
		addTextElement(row, "td", "", Number.isNaN(date.getTime())
			? activity.date
			: date.toLocaleDateString("en-JM", { day: "2-digit", month: "short", year: "numeric" }));
		const descriptionCell = document.createElement("td");
		addTextElement(descriptionCell, "strong", "", activity.label);
		addTextElement(descriptionCell, "small", "recent-activity-detail", activity.detail);
		row.append(descriptionCell);
		addTextElement(row, "td", "", activity.status);
		const amountPrefix = activity.positive ? "+" : activity.isRequest ? "" : "−";
		addTextElement(row, "td", `amount-column ${activity.positive ? "amount-positive" : ""}`, `${amountPrefix}${money(activity.amount)}`);
		container.append(row);
	});
}

function renderBudgets(budgets, transactions) {
	const container = document.querySelector("#budget-list");
	container.replaceChildren();
	if (!budgets.length) {
		renderEmptyState(container, "No budgets yet. Add a budget to begin.");
		return;
	}
	budgets.forEach((budget, index) => {
		const spent = transactions.filter((transaction) => transaction.entry_type === "expense" && transaction.status === "completed" && transaction.category.toLowerCase() === budget.category.toLowerCase() && transaction.transaction_date >= budget.period_start && transaction.transaction_date <= budget.period_end).reduce((sum, transaction) => sum + Number(transaction.amount), 0);
		const allocated = Number(budget.allocated_amount);
		const progress = allocated > 0 ? Math.min(100, spent / allocated * 100) : 0;
		const item = document.createElement("div");
		item.className = "budget-item";
		const label = document.createElement("div");
		label.className = "budget-label";
		addTextElement(label, "strong", "", budget.category);
		const amount = document.createElement("span");
		amount.append(document.createTextNode(`${money(spent)} `));
		addTextElement(amount, "small", "", `of ${money(allocated)}`);
		label.append(amount);
		item.append(label);
		const track = document.createElement("div");
		track.className = "progress-track";
		const fill = document.createElement("i");
		fill.className = ["progress-blue", "progress-green", "progress-orange"][index % 3];
		fill.style.setProperty("--progress", `${progress}%`);
		track.append(fill);
		item.append(track);
		addTextElement(item, "small", "budget-period", `${budget.period_start} to ${budget.period_end}`);
		container.append(item);
	});
}

function renderPending(pendingTransactions, accounts, pendingRequests = []) {
	const count = document.querySelector("#pending-count");
	const container = document.querySelector("#pending-list");
	const accountsById = new Map(accounts.map((account) => [account.id, account]));
	const items = [
		...pendingTransactions.map((transaction) => ({
			sortDate: transaction.created_at || transaction.transaction_date,
			icon: transaction.entry_type === "income" ? "↓" : "↑",
			title: transaction.description,
			detail: `${accountsById.get(transaction.account_id)?.name || "Account"} · ${money(transaction.amount)} · Transaction`,
			status: transaction.status
		})),
		...pendingRequests.map((request) => ({
			sortDate: request.created_at || request.requested_for,
			icon: "▣",
			title: request.item_name,
			detail: `${requestStatusLabel(request.status)} · ${money(request.amount)} · ${request.requester_name || "You"}`,
			status: request.status
		}))
	].sort((left, right) => Date.parse(right.sortDate) - Date.parse(left.sortDate));
	count.textContent = String(items.length);
	container.replaceChildren();
	if (!items.length) {
		renderEmptyState(container, "Nothing is waiting for review.");
		return;
	}
	items.slice(0, 5).forEach((item) => {
		const row = document.createElement("div");
		row.className = "approval-row";
		addTextElement(row, "span", "approval-icon", item.icon);
		const details = document.createElement("span");
		addTextElement(details, "strong", "", item.title);
		addTextElement(details, "small", "", item.detail);
		row.append(details);
		container.append(row);
	});
}

function renderCashflow(transactions, now) {
	const chart = document.querySelector("#monthly-chart");
	chart.replaceChildren();
	const months = Array.from({ length: 6 }, (_, index) => new Date(now.getFullYear(), now.getMonth() - 5 + index, 1));
	const values = months.map((month) => {
		const key = `${month.getFullYear()}-${String(month.getMonth() + 1).padStart(2, "0")}`;
		const periodTransactions = transactions.filter((item) => item.status === "completed" && item.transaction_date.startsWith(key));
		return {
			label: new Intl.DateTimeFormat("en-JM", { month: "short" }).format(month),
			income: periodTransactions.filter((item) => item.entry_type === "income").reduce((sum, item) => sum + Number(item.amount), 0),
			expenses: periodTransactions.filter((item) => item.entry_type === "expense").reduce((sum, item) => sum + Number(item.amount), 0)
		};
	});
	const maxValue = Math.max(1, ...values.flatMap((item) => [item.income, item.expenses]));
	values.forEach((month) => {
		const group = document.createElement("div");
		group.className = "bar-group";
		const pair = document.createElement("div");
		pair.className = "bar-pair";
		const income = document.createElement("i");
		income.className = "bar income";
		income.style.setProperty("--height", `${month.income / maxValue * 100}%`);
		const expenses = document.createElement("i");
		expenses.className = "bar expense";
		expenses.style.setProperty("--height", `${month.expenses / maxValue * 100}%`);
		pair.append(income, expenses);
		group.append(pair);
		addTextElement(group, "span", "", month.label);
		chart.append(group);
	});
}

function populateAccountOptions(accounts) {
	const select = document.querySelector("#transaction-account");
	select.replaceChildren();
	const placeholder = document.createElement("option");
	placeholder.value = "";
	placeholder.textContent = accounts.length ? "Select an account" : "Add an account first";
	select.append(placeholder);
	accounts.forEach((account) => {
		const option = document.createElement("option");
		option.value = account.id;
		option.textContent = account.name;
		select.append(option);
	});
}

function updatePageFromHash() {
	const requestedPage = window.location.hash.slice(1);
	const allowedPage = requestedPage === "users" && !canManageUsers || requestedPage === "requests" && !canUseRequests
		? "overview"
		: requestedPage;
	const currentPage = [...document.querySelectorAll(".page-content[data-page]")]
	.find((page) => page.dataset.page === allowedPage)
	|| document.querySelector('.page-content[data-page="overview"]');
	const currentLink = [...document.querySelectorAll(".nav-link")]
		.find((link) => link.hash === `#${currentPage.dataset.page}`)
		|| document.querySelector('.nav-link[href="#overview"]');
	document.querySelectorAll(".page-content[data-page]").forEach((page) => {
		page.hidden = page !== currentPage;
	});
	document.querySelector("#dashboard-toolbar").hidden = ["chart-of-accounts", "users", "requests"].includes(currentPage.dataset.page);
	document.querySelector(".crumbs strong").textContent = currentLink.title;
	document.title = `${currentLink.title} | DGC`;
	document.querySelectorAll(".nav-link").forEach((link) => {
		const isCurrent = link === currentLink;
		link.classList.toggle("is-active", isCurrent);
		if (isCurrent) link.setAttribute("aria-current", "page");
		else link.removeAttribute("aria-current");
	});
}

function normalizeCoaText(value) {
	return value.toLocaleLowerCase().replace(/\s+/g, " ").trim();
}

function findCoaCategory(categoryId) {
	return coaCategories.find((category) => category.id === categoryId);
}

function accountSearchText(account) {
	return [
		account.code,
		account.code.replaceAll(" ", ""),
		account.name,
		account.description,
		account.classification,
		...(account.keywords || []),
		...(account.legacyCodes || [])
	].join(" ");
}

function findCoaAccounts(query) {
	const normalizedQuery = normalizeCoaText(query);
	const compactQuery = normalizedQuery.replaceAll(" ", "");
	if (/^[0-9 ]+$/.test(query)) {
		const codePrefixMatches = coaAccounts.filter((account) => account.code.replaceAll(" ", "").startsWith(compactQuery));
		if (codePrefixMatches.length) {
			return codePrefixMatches.sort((left, right) => left.code.localeCompare(right.code, undefined, { numeric: true }));
		}
	}
	return coaAccounts.filter((account) => normalizeCoaText(accountSearchText(account)).includes(normalizedQuery)
		|| accountSearchText(account).replaceAll(" ", "").toLocaleLowerCase().includes(compactQuery));
}

function renderCoaDetail(account) {
	const detail = document.querySelector("#coa-detail");
	detail.replaceChildren();
	if (!account) {
		addTextElement(detail, "p", "coa-detail-empty", "Select an account-code match to see its description, source and place in the hierarchy.");
		return;
	}

	const templateSourced = account.sourceTable === "Uploaded monthly cash-flow template";
	addTextElement(detail, "p", "coa-detail-label", templateSourced ? "TEMPLATE-SOURCED CODE" : "VERIFIED ACCOUNT");
	addTextElement(detail, "h3", "", account.name);
	addTextElement(detail, "p", "coa-detail-code", account.code);
	addTextElement(detail, "p", "coa-detail-description", account.description);
	if (account.warning) addTextElement(detail, "p", "coa-account-warning", account.warning);
	addTextElement(detail, "span", "coa-detail-caption", "Classification");
	addTextElement(detail, "p", "coa-detail-classification", account.classification);

	const parents = [];
	let parent = findCoaCategory(account.parentId);
	while (parent) {
		parents.unshift(parent);
		parent = parent.parentId ? findCoaCategory(parent.parentId) : null;
	}
	addTextElement(detail, "span", "coa-detail-caption", "Parent category / hierarchy");
	addTextElement(detail, "p", "coa-detail-hierarchy", [...parents.map((item) => item.name), account.name].join("  ›  "));
	if (account.legacyCodes?.length) {
		addTextElement(detail, "span", "coa-detail-caption", "Legacy code(s) shown in the source table");
		addTextElement(detail, "p", "coa-detail-hierarchy", account.legacyCodes.join(", "));
	}

	const matchingCategory = coaCategories.find((category) => category.code === account.code);
	const subcategories = matchingCategory
		? coaCategories.filter((category) => category.parentId === matchingCategory.id)
		: [];
	if (subcategories.length) {
		addTextElement(detail, "span", "coa-detail-caption", "Related subcategories");
		const list = document.createElement("ul");
		list.className = "coa-related-list";
		subcategories.forEach((category) => {
			const entry = document.createElement("li");
			const label = document.createElement("span");
			label.className = "coa-related-category";
			addTextElement(label, "span", "coa-related-code", category.code || "Code not verified");
			addTextElement(label, "span", "", category.name);
			entry.append(label);
			list.append(entry);
		});
		detail.append(list);
	}

	const related = coaAccounts.filter((item) => item.parentId === account.parentId && item.code !== account.code);
	if (related.length) {
		addTextElement(detail, "span", "coa-detail-caption", "Related accounts in this category");
		const list = document.createElement("ul");
		list.className = "coa-related-list";
		related.slice(0, 7).forEach((item) => {
			const entry = document.createElement("li");
			const button = document.createElement("button");
			button.type = "button";
			button.dataset.coaAccount = item.code;
			addTextElement(button, "span", "coa-related-code", item.code);
			addTextElement(button, "span", "", item.name);
			entry.append(button);
			list.append(entry);
		});
		detail.append(list);
	}

	if (templateSourced) {
		addTextElement(detail, "p", "coa-detail-source", `Source: user-provided monthly cash-flow template, row ${account.sourcePage}`);
	} else {
		const source = document.createElement("a");
		source.className = "coa-detail-source";
		source.href = coaSource.url;
		source.target = "_blank";
		source.rel = "noopener noreferrer";
		source.textContent = `Source: ${coaSource.title}, ${coaSource.date} — ${coaSource.table}, page ${account.sourcePage}`;
		detail.append(source);
	}
}

function createCoaAccountButton(account, className = "coa-result") {
	const button = document.createElement("button");
	button.type = "button";
	button.className = className;
	button.dataset.coaAccount = account.code;
	const code = addTextElement(button, "span", "coa-account-code", account.code);
	code.setAttribute("aria-label", `Code ${account.code}`);
	addTextElement(button, "strong", "coa-account-name", account.name);
	addTextElement(button, "span", "coa-account-description", account.description);
	if (account.warning) addTextElement(button, "span", "coa-account-warning", account.warning);
	addTextElement(button, "span", "coa-account-classification", account.classification);
	return button;
}

function renderCoaSearch(query) {
	const results = document.querySelector("#coa-results");
	const count = document.querySelector("#coa-result-count");
	results.replaceChildren();
	renderCoaDetail(null);

	if (!query) {
		count.textContent = "Enter a name, description, code or keyword.";
		addTextElement(results, "p", "coa-empty-state", "Search to see matching account codes, or browse classifications below.");
		return;
	}

	const matches = findCoaAccounts(query);
	count.textContent = matches.length
		? `${matches.length} account-code ${matches.length === 1 ? "match" : "matches"} found.`
		: "No account code matches this search.";

	matches.forEach((account) => results.append(createCoaAccountButton(account)));
	const possibleMatch = coaPossibleMatches.find((item) => item.terms.some((term) => {
		const normalizedTerm = normalizeCoaText(term);
		return normalizedTerm.includes(normalizedQuery) || normalizedQuery.includes(normalizedTerm);
	}));
	if (possibleMatch) {
		const section = document.createElement("section");
		section.className = "coa-possible-matches";
		addTextElement(section, "h4", "", "Possible classifications — verification required");
		addTextElement(section, "p", "", "These are context-dependent possibilities, not verified account-code matches. Confirm the current code and your organization's accounting policy before posting.");
		possibleMatch.matches.forEach((match) => {
			const item = document.createElement("article");
			item.className = "coa-possible-match";
			addTextElement(item, "strong", "", match.title);
			addTextElement(item, "p", "", match.description);
			section.append(item);
		});
		results.append(section);
	}
	if (!matches.length && !possibleMatch) {
		addTextElement(results, "p", "coa-empty-state", "This term is not covered by the verified entries. Check the official manual or ask your Accounts Team to confirm the applicable code.");
	}
}

function renderCoaCategory(category, depth = 0) {
	const details = document.createElement("details");
	details.className = "coa-category";
	if (depth > 0) details.classList.add("coa-category-nested");
	const summary = document.createElement("summary");
	addTextElement(summary, "span", "coa-category-name", category.name);
	if (category.code) addTextElement(summary, "span", "coa-category-code", category.code);
	details.append(summary);
	const body = document.createElement("div");
	body.className = "coa-category-body";
	addTextElement(body, "p", "coa-category-description", category.description);
	if (category.coverage) addTextElement(body, "p", "coa-category-coverage", category.coverage);

	const childCategories = coaCategories.filter((item) => item.parentId === category.id);
	childCategories.forEach((item) => body.append(renderCoaCategory(item, depth + 1)));
	const accounts = coaAccounts.filter((account) => account.parentId === category.id);
	accounts.forEach((account) => body.append(createCoaAccountButton(account, "coa-category-account")));
	if (!childCategories.length && !accounts.length && !category.coverage) {
		addTextElement(body, "p", "coa-category-coverage", "No account codes have been verified for this category in the current dataset.");
	}
	details.append(body);
	return details;
}

function renderCoaCategories() {
	const categories = document.querySelector("#coa-categories");
	categories.replaceChildren();
	coaCategories.filter((category) => !category.parentId).forEach((category) => {
		categories.append(renderCoaCategory(category));
	});
}

document.querySelector("#coa-data-count").textContent = `${coaAccounts.length} searchable entries · ${coaSource.date}`;
document.querySelector("#coa-search").addEventListener("input", (event) => renderCoaSearch(event.currentTarget.value.trim()));
document.querySelectorAll("[data-coa-query]").forEach((button) => {
	button.addEventListener("click", () => {
		const search = document.querySelector("#coa-search");
		search.value = button.dataset.coaQuery;
		renderCoaSearch(search.value);
		search.focus();
	});
});
document.querySelector("#coa-results").addEventListener("click", (event) => {
	const button = event.target.closest("[data-coa-account]");
	if (!button) return;
	const account = coaAccounts.find((item) => item.code === button.dataset.coaAccount);
	if (account) renderCoaDetail(account);
});
document.querySelector("#coa-categories").addEventListener("click", (event) => {
	const button = event.target.closest("[data-coa-account]");
	if (!button) return;
	const account = coaAccounts.find((item) => item.code === button.dataset.coaAccount);
	if (account) renderCoaDetail(account);
});
renderCoaCategories();
window.addEventListener("hashchange", () => {
	updatePageFromHash();
	if (window.location.hash === "#users" && canManageUsers) loadUsers();
	if (window.location.hash === "#requests" && canUseRequests) {
		refreshWorkspaceData().catch((error) => setRequestsMessage(`Could not load requests and allocations: ${error.message}`, true));
	}
});
updatePageFromHash();


function localDateInput(date) {
	return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function setEntryMode(type) {
	document.querySelectorAll(".entry-mode").forEach((button) => {
		const isActive = button.dataset.entryMode === type;
		button.classList.toggle("is-active", isActive);
		button.setAttribute("aria-pressed", String(isActive));
	});
	document.querySelectorAll(".record-form").forEach((form) => {
		form.hidden = form.dataset.recordType !== type;
	});
	document.querySelector("#entry-dialog-title").textContent = `Add ${type}`;
	dialogMessage.textContent = "";
	dialogMessage.classList.remove("is-error");
}

document.querySelectorAll("[data-open-entry]").forEach((button) => {
	button.addEventListener("click", () => {
		if (!activeOrganizationId) {
			setWorkspaceMessage("This account needs finance organization membership before it can add records.", true);
			return;
		}
		setEntryMode(button.dataset.openEntry);
		entryDialog.showModal();
	});
});

document.querySelectorAll(".entry-mode").forEach((button) => {
	button.addEventListener("click", () => setEntryMode(button.dataset.entryMode));
});

document.querySelector("#close-entry").addEventListener("click", () => entryDialog.close());
entryDialog.addEventListener("click", (event) => {
	if (event.target === entryDialog) entryDialog.close();
});

const todayInput = localDateInput(new Date());
document.querySelector("#transaction-form [name='transaction_date']").value = todayInput;
document.querySelector("#petty-cash-form [name='transaction_date']").value = todayInput;
document.querySelector("#budget-form [name='period_start']").value = localDateInput(new Date(new Date().getFullYear(), new Date().getMonth(), 1));
document.querySelector("#budget-form [name='period_end']").value = localDateInput(new Date(new Date().getFullYear(), new Date().getMonth() + 1, 0));
document.querySelector("#purchase-request-form [name='requested_for']").value = todayInput;
document.querySelector("#purchase-request-form [name='report_month']").value = todayInput.slice(0, 7);
document.querySelector("#monthly-report-form [name='month']").value = todayInput.slice(0, 7);
document.querySelector("#allocation-form [name='period_start']").value = localDateInput(new Date(new Date().getFullYear(), new Date().getMonth(), 1));
document.querySelector("#allocation-form [name='period_end']").value = localDateInput(new Date(new Date().getFullYear(), new Date().getMonth() + 1, 0));
renderAllocationCodeLines();
renderAllocationCoaSuggestions("");
updateRequestMonthlyTotal();
renderRequestCodeSuggestions("");

document.querySelectorAll(".record-form").forEach((form) => {
	form.addEventListener("submit", async (event) => {
		event.preventDefault();
		if (!activeOrganizationId) {
			dialogMessage.textContent = "No finance organization is available for this account.";
			dialogMessage.classList.add("is-error");
			return;
		}
		const type = form.dataset.recordType;
		const record = Object.fromEntries(new FormData(form));
		["opening_balance", "amount", "allocated_amount"].forEach((key) => {
			if (record[key] !== undefined) record[key] = Number(record[key]);
		});
		const submitButton = form.querySelector("[type='submit']");
		submitButton.disabled = true;
		dialogMessage.textContent = "Saving...";
		dialogMessage.classList.remove("is-error");
		try {
			await apiRequest("records", { method: "POST", body: { type, record } });
			form.reset();
			await refreshWorkspaceData();
			entryDialog.close();
			setWorkspaceMessage(`${type[0].toUpperCase()}${type.slice(1)} saved.`);
		} catch (error) {
			dialogMessage.textContent = error.message || "Could not save this record. Try again.";
			dialogMessage.classList.add("is-error");
		} finally {
			submitButton.disabled = false;
		}
	});
});
function exportTransactions() {
	const rows = [...document.querySelectorAll(".transactions-panel tbody tr.transaction-row")];
	const values = [
		["Description", "Reference", "Category", "Date", "Status", "Amount"],
		...rows.map((row) => {
			const cells = row.querySelectorAll("td");
			return [
				cells[0].querySelector("strong").textContent,
				cells[0].querySelector("small").textContent,
				cells[1].textContent,
				cells[2].textContent,
				cells[3].textContent,
				cells[4].textContent
			];
		})
	];
	const csv = values.map((row) => row.map((value) => `"${value.replaceAll('"', '""')}"`).join(",")).join("\r\n");
	const file = new Blob(["\ufeff", csv], { type: "text/csv;charset=utf-8" });
	const url = URL.createObjectURL(file);
	const download = document.createElement("a");
	download.href = url;
	download.download = "financial-transactions.csv";
	download.click();
	URL.revokeObjectURL(url);
}

document.querySelector("#export-csv").addEventListener("click", exportTransactions);
document.querySelector("#export-pdf").addEventListener("click", () => window.print());
document.querySelector("#print-page").addEventListener("click", () => window.print());
document.querySelector("#logout-button").addEventListener("click", async () => {
	try {
		const result = await apiRequest("signout", { method: "POST" });
		csrfToken = result.csrf_token || "";
		activeOrganizationId = null;
		canManagePettyCash = false;
		canManageUsers = false;
		canManageFinanceRecords = false;
		canViewMonthlyReport = false;
		canUseRequests = false;
		canManageAllocations = false;
		currentRole = "member";
		currentIsDgcDelegate = false;
		userId = "";
		clearMonthlyReportPreview();
		document.querySelector("#user-management-link").hidden = true;
		document.querySelector("#requests-link").hidden = true;
		document.querySelectorAll("[data-open-entry]:not(#add-petty-cash)").forEach((button) => { button.hidden = true; });
		document.querySelector("#add-petty-cash").hidden = true;
		document.querySelector("[data-entry-mode='petty-cash']").hidden = true;
		financeData = { accounts: [], transactions: [], budgets: [], petty_cash: [] };
		requestData = { allocations: [], code_budgets: [], monthly_code_budgets: [], requests: [], delegation: { active: false, alternate_name: null } };
		document.querySelector("#allocation-entry-panel").hidden = true;
		document.querySelector("#allocation-list").hidden = true;
		document.querySelector("#annual-code-budget-panel").hidden = true;
		document.querySelector("#monthly-code-budget-panel").hidden = true;
		document.querySelector("#request-entry-panel").hidden = true;
		document.querySelector("#delegation-panel").hidden = true;
		renderDashboard();
		showSession(null);
	} catch (error) {
		setAuthMessage(error.message || "Could not sign out.", true);
	}
});
