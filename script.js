const today = new Date();
const readableDate = new Intl.DateTimeFormat("en-GB", {
	weekday: "long",
	day: "numeric",
	month: "long",
	year: "numeric"
}).format(today);

document.querySelector("#current-date").textContent = readableDate;
document.querySelector("#welcome-date").textContent = readableDate;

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

function exportTransactions() {
	const rows = [...document.querySelectorAll(".transactions-panel tbody tr")];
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
document.querySelector("#logout-button").addEventListener("click", () => {
	window.alert("Sign-in is not connected in this demo, so there is no active session to end.");
});
