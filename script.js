import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const supabase = createClient(
	"https://gejnlhbluxaciewynhfo.supabase.co",
	"sb_publishable_4iC8h0AQ9_0-Fg1-Qkaktw_VIsFUBlL"
);

const authScreen = document.querySelector("#auth-screen");
const appShell = document.querySelector(".app-shell");
const authForm = document.querySelector("#auth-form");
const passwordRecoveryForm = document.querySelector("#password-recovery-form");
const authMessage = document.querySelector("#auth-message");
const authPassword = document.querySelector("#auth-password");
const authSubmit = document.querySelector("#auth-submit");
const authReset = document.querySelector("#auth-reset");
const recoverySubmit = document.querySelector("#password-recovery-submit");
const cancelRecovery = document.querySelector("#cancel-password-recovery");
const workspaceAlert = document.querySelector("#workspace-alert");
const entryDialog = document.querySelector("#entry-dialog");
const dialogMessage = document.querySelector("#dialog-message");
let authMode = "signin";
let passwordRecoveryMode = false;
let activeOrganizationId = null;
let financeData = { accounts: [], transactions: [], budgets: [] };

function showSession(session) {
	const isSignedIn = Boolean(session?.user) && !passwordRecoveryMode;
	authScreen.hidden = isSignedIn;
	appShell.hidden = !isSignedIn;
}

function setAuthMessage(message, isError = false) {
	authMessage.textContent = message;
	authMessage.classList.toggle("is-error", isError);
}

function getAuthRedirectUrl() {
	if (window.location.protocol !== "http:" && window.location.protocol !== "https:") return undefined;
	return `${window.location.origin}${window.location.pathname}`;
}

function showPasswordRecovery() {
	passwordRecoveryMode = true;
	document.querySelector(".auth-modes").hidden = true;
	authForm.hidden = true;
	authReset.hidden = true;
	passwordRecoveryForm.hidden = false;
	cancelRecovery.hidden = false;
	document.querySelector("#auth-title").textContent = "Set a new password";
	document.querySelector("#auth-description").textContent = "Choose a new password for your account.";
	setAuthMessage("");
	showSession(null);
}

function restoreSignInForm() {
	passwordRecoveryMode = false;
	authMode = "signin";
	document.querySelector(".auth-modes").hidden = false;
	document.querySelectorAll(".auth-mode").forEach((button) => {
		const isActive = button.dataset.mode === "signin";
		button.classList.toggle("is-active", isActive);
		button.setAttribute("aria-pressed", String(isActive));
	});
	authForm.hidden = false;
	authReset.hidden = false;
	passwordRecoveryForm.hidden = true;
	cancelRecovery.hidden = true;
	document.querySelector("#auth-title").textContent = "Sign in to your account";
	document.querySelector("#auth-description").textContent = "Use your finance workspace account to continue.";
	authPassword.autocomplete = "current-password";
	showSession(null);
}

document.querySelectorAll(".auth-mode").forEach((button) => {
	button.addEventListener("click", () => {
		authMode = button.dataset.mode;
		document.querySelectorAll(".auth-mode").forEach((item) => {
			const isActive = item === button;
			item.classList.toggle("is-active", isActive);
			item.setAttribute("aria-pressed", String(isActive));
		});
		const isSignUp = authMode === "signup";
		document.querySelector("#auth-title").textContent = isSignUp ? "Create your account" : "Sign in to your account";
		authSubmit.textContent = "Continue";
		authPassword.autocomplete = isSignUp ? "new-password" : "current-password";
		authReset.hidden = isSignUp;
		setAuthMessage("");
	});
});

authForm.addEventListener("submit", async (event) => {
	event.preventDefault();
	const formData = new FormData(authForm);
	const email = formData.get("email").trim();
	const password = formData.get("password");
	authSubmit.disabled = true;
	setAuthMessage(authMode === "signup" ? "Creating your account..." : "Signing in...");

	try {
		const redirectUrl = getAuthRedirectUrl();
		const result = authMode === "signup"
			? await supabase.auth.signUp({ email, password, options: redirectUrl ? { emailRedirectTo: redirectUrl } : undefined })
			: await supabase.auth.signInWithPassword({ email, password });

		if (result.error) {
			setAuthMessage(result.error.message, true);
		} else if (authMode === "signup" && !result.data.session) {
			setAuthMessage("Check your email to confirm your account, then sign in.");
		} else {
			setAuthMessage("");
			await loadWorkspace(result.data.session);
		}
	} catch (error) {
		setAuthMessage(error.message || "Could not connect. Check your connection and try again.", true);
	} finally {
		authSubmit.disabled = false;
	}
});

authReset.addEventListener("click", async () => {
	const email = document.querySelector("#auth-email").value.trim();
	if (!email) {
		setAuthMessage("Enter your email address first.", true);
		return;
	}
	try {
		const redirectUrl = getAuthRedirectUrl();
		const { error } = await supabase.auth.resetPasswordForEmail(email, redirectUrl ? { redirectTo: redirectUrl } : undefined);
		setAuthMessage(error ? error.message : "If that account exists, a password reset email is on its way.", Boolean(error));
	} catch (error) {
		setAuthMessage(error.message || "Could not send the reset email. Try again.", true);
	}
});

passwordRecoveryForm.addEventListener("submit", async (event) => {
	event.preventDefault();
	const newPassword = document.querySelector("#new-password").value;
	const confirmPassword = document.querySelector("#confirm-password").value;
	if (newPassword !== confirmPassword) {
		setAuthMessage("The passwords do not match.", true);
		return;
	}
	recoverySubmit.disabled = true;
	setAuthMessage("Updating your password...");
	try {
		const { error } = await supabase.auth.updateUser({ password: newPassword });
		if (error) throw error;
		await supabase.auth.signOut();
		restoreSignInForm();
		passwordRecoveryForm.reset();
		setAuthMessage("Password updated. Sign in with your new password.");
	} catch (error) {
		setAuthMessage(error.message || "Could not update the password. Request a new recovery email and try again.", true);
	} finally {
		recoverySubmit.disabled = false;
	}
});

cancelRecovery.addEventListener("click", async () => {
	try {
		await supabase.auth.signOut();
	} finally {
		restoreSignInForm();
		setAuthMessage("");
	}
});

supabase.auth.onAuthStateChange((event, session) => {
	if (event === "PASSWORD_RECOVERY") {
		showPasswordRecovery();
		return;
	}
	showSession(session);
	if (!session) {
		activeOrganizationId = null;
		financeData = { accounts: [], transactions: [], budgets: [] };
		renderDashboard();
	}
});
supabase.auth.getSession().then(({ data, error }) => {
	if (error) {
		setAuthMessage(error.message, true);
		return;
	}
	showSession(data.session);
	if (data.session) loadWorkspace(data.session);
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

async function loadWorkspace(session) {
	if (!session?.user) return;
	setWorkspaceMessage("Loading your finance workspace...");
	const { data: memberships, error: membershipError } = await supabase
		.from("organization_members")
		.select("organization_id, role")
		.eq("user_id", session.user.id)
		.limit(1);

	if (membershipError) {
		setWorkspaceMessage(`Could not load workspace access: ${membershipError.message}`, true);
		return;
	}

	const membership = memberships?.[0];
	if (!membership) {
		activeOrganizationId = null;
		financeData = { accounts: [], transactions: [], budgets: [] };
		renderDashboard();
		setWorkspaceMessage("Your sign-in worked, but this account is not assigned to a finance organization yet. An admin must add it in Supabase under organization_members.", true);
		return;
	}

	activeOrganizationId = membership.organization_id;
	const userLabel = session.user.user_metadata?.full_name || session.user.email || "Finance user";
	document.querySelector("#user-name").textContent = userLabel;
	document.querySelector("#welcome-name").textContent = userLabel;
	document.querySelector("#user-role").textContent = membership.role === "admin" ? "Administrator" : "Finance member";
	const headerName = document.querySelector(".user-chip strong");
	const headerRole = document.querySelector(".user-chip small");
	if (headerName) headerName.textContent = userLabel;
	if (headerRole) headerRole.textContent = membership.role === "admin" ? "Administrator" : "Finance member";

	try {
		await refreshWorkspaceData();
		setWorkspaceMessage("");
	} catch (error) {
		setWorkspaceMessage(`Could not load finance records: ${error.message}`, true);
	}
}

async function refreshWorkspaceData() {
	if (!activeOrganizationId) return;
	const [accountsResult, transactionsResult, budgetsResult] = await Promise.all([
		supabase.from("financial_accounts").select("*").eq("organization_id", activeOrganizationId).order("created_at", { ascending: false }),
		supabase.from("transactions").select("*").eq("organization_id", activeOrganizationId).order("transaction_date", { ascending: false }),
		supabase.from("budgets").select("*").eq("organization_id", activeOrganizationId).order("period_start", { ascending: false })
	]);
	const resultError = accountsResult.error || transactionsResult.error || budgetsResult.error;
	if (resultError) throw resultError;
	financeData = {
		accounts: accountsResult.data || [],
		transactions: transactionsResult.data || [],
		budgets: budgetsResult.data || []
	};
	renderDashboard();
}

function renderDashboard() {
	const { accounts, transactions, budgets } = financeData;
	const now = new Date();
	const monthName = new Intl.DateTimeFormat("en-JM", { month: "long", year: "numeric" }).format(now);
	const currentMonthTransactions = transactions.filter((transaction) => {
		const date = new Date(`${transaction.transaction_date}T00:00:00`);
		return date.getFullYear() === now.getFullYear() && date.getMonth() === now.getMonth() && transaction.status === "completed";
	});
	const monthlyIncome = currentMonthTransactions.filter((item) => item.entry_type === "income").reduce((sum, item) => sum + Number(item.amount), 0);
	const monthlyExpenses = currentMonthTransactions.filter((item) => item.entry_type === "expense").reduce((sum, item) => sum + Number(item.amount), 0);
	const pendingTransactions = transactions.filter((item) => item.status === "pending");
	const accountBalances = new Map(accounts.map((account) => [account.id, Number(account.opening_balance)]));
	transactions.filter((item) => item.status === "completed").forEach((item) => {
		const balance = accountBalances.get(item.account_id) || 0;
		accountBalances.set(item.account_id, balance + (item.entry_type === "income" ? 1 : -1) * Number(item.amount));
	});
	const cashPosition = [...accountBalances.values()].reduce((sum, balance) => sum + balance, 0);

	document.querySelector("#metric-cash").textContent = money(cashPosition);
	document.querySelector("#metric-income").textContent = money(monthlyIncome);
	document.querySelector("#metric-expenses").textContent = money(monthlyExpenses);
	document.querySelector("#metric-pending").textContent = String(pendingTransactions.length);
	document.querySelector("#metric-net").textContent = `${monthlyIncome >= monthlyExpenses ? "+" : "−"}${money(Math.abs(monthlyIncome - monthlyExpenses))}`;
	document.querySelector("#metric-month-income").textContent = monthName;
	document.querySelector("#metric-month-expenses").textContent = monthName;
	document.querySelector("#metric-month-net").textContent = monthName;

	renderAccounts(accounts, accountBalances);
	renderTransactions(transactions, accounts);
	renderBudgets(budgets, transactions);
	renderPending(pendingTransactions, accounts);
	renderCashflow(transactions, now);
	populateAccountOptions(accounts);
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

function renderTransactions(transactions, accounts) {
	const container = document.querySelector("#transaction-list");
	container.replaceChildren();
	if (!transactions.length) {
		const row = document.createElement("tr");
		const cell = addTextElement(row, "td", "empty-state", "No transactions yet. Add one to begin.");
		cell.colSpan = 5;
		container.append(row);
		return;
	}
	const accountsById = new Map(accounts.map((account) => [account.id, account]));
	transactions.slice(0, 10).forEach((transaction) => {
		const row = document.createElement("tr");
		row.className = "transaction-row";
		const descriptionCell = document.createElement("td");
		addTextElement(descriptionCell, "span", `transaction-mark ${transaction.entry_type === "income" ? "income-mark" : "expense-mark"}`, transaction.entry_type === "income" ? "↓" : "↑");
		const title = document.createElement("span");
		title.className = "transaction-title";
		addTextElement(title, "strong", "", transaction.description);
		addTextElement(title, "small", "", accountsById.get(transaction.account_id)?.name || "Finance account");
		descriptionCell.append(title);
		row.append(descriptionCell);
		const categoryCell = document.createElement("td");
		addTextElement(categoryCell, "span", "", transaction.category);
		row.append(categoryCell);
		const dateCell = document.createElement("td");
		addTextElement(dateCell, "span", "", new Date(`${transaction.transaction_date}T00:00:00`).toLocaleDateString("en-JM", { day: "2-digit", month: "short", year: "numeric" }));
		row.append(dateCell);
		const statusCell = document.createElement("td");
		addTextElement(statusCell, "span", `status-pill ${transaction.status === "completed" ? "status-paid" : "status-pending"}`, transaction.status === "completed" ? "Completed" : "Pending");
		row.append(statusCell);
		addTextElement(row, "td", `amount-column ${transaction.entry_type === "income" ? "amount-positive" : ""}`, `${transaction.entry_type === "income" ? "+" : "−"}${money(transaction.amount)}`);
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

function renderPending(pendingTransactions, accounts) {
	const count = document.querySelector("#pending-count");
	const container = document.querySelector("#pending-list");
	count.textContent = String(pendingTransactions.length);
	container.replaceChildren();
	if (!pendingTransactions.length) {
		renderEmptyState(container, "Nothing is waiting for review.");
		return;
	}
	const accountsById = new Map(accounts.map((account) => [account.id, account]));
	pendingTransactions.slice(0, 4).forEach((transaction) => {
		const row = document.createElement("div");
		row.className = "approval-row";
		addTextElement(row, "span", "approval-icon", transaction.entry_type === "income" ? "↓" : "↑");
		const details = document.createElement("span");
		addTextElement(details, "strong", "", transaction.description);
		addTextElement(details, "small", "", `${accountsById.get(transaction.account_id)?.name || "Account"} · ${money(transaction.amount)}`);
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

document.querySelectorAll(".nav-link").forEach((link) => {
	link.addEventListener("click", () => {
		document.querySelectorAll(".nav-link").forEach((item) => {
			item.classList.remove("is-active");
			item.removeAttribute("aria-current");
		});
		link.classList.add("is-active");
		link.setAttribute("aria-current", "page");
	});
});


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
document.querySelector("#budget-form [name='period_start']").value = localDateInput(new Date(new Date().getFullYear(), new Date().getMonth(), 1));
document.querySelector("#budget-form [name='period_end']").value = localDateInput(new Date(new Date().getFullYear(), new Date().getMonth() + 1, 0));

document.querySelectorAll(".record-form").forEach((form) => {
	form.addEventListener("submit", async (event) => {
		event.preventDefault();
		if (!activeOrganizationId) {
			dialogMessage.textContent = "No finance organization is available for this account.";
			dialogMessage.classList.add("is-error");
			return;
		}
		const type = form.dataset.recordType;
		const tableByType = { account: "financial_accounts", transaction: "transactions", budget: "budgets" };
		const payload = Object.fromEntries(new FormData(form));
		payload.organization_id = activeOrganizationId;
		["opening_balance", "amount", "allocated_amount"].forEach((key) => {
			if (payload[key] !== undefined) payload[key] = Number(payload[key]);
		});
		if (type === "account" && !payload.institution) payload.institution = null;
		const submitButton = form.querySelector("[type='submit']");
		submitButton.disabled = true;
		dialogMessage.textContent = "Saving...";
		dialogMessage.classList.remove("is-error");
		try {
			const { error } = await supabase.from(tableByType[type]).insert(payload);
			if (error) throw error;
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
	const { error } = await supabase.auth.signOut();
	if (error) setAuthMessage(error.message, true);
});
