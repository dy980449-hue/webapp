// 입력 폼과 입력칸을 가져옵니다.
const form = document.getElementById("transaction-form");
const dateInput = document.getElementById("date");
const typeSelect = document.getElementById("type");
const categorySelect = document.getElementById("category");
const descriptionInput = document.getElementById("description");
const amountInput = document.getElementById("amount");

// 내역 표와 빈 목록 안내 문구를 가져옵니다.
const transactionList = document.getElementById("transaction-list");
const emptyMessage = document.getElementById("empty-message");
const tableWrap = document.getElementById("table-wrap");

// 구분별로 선택할 수 있는 카테고리와 이모지를 정합니다.
const categoriesByType = {
  income: [
    { name: "월급", emoji: "💼" },
    { name: "용돈", emoji: "💰" },
    { name: "기타", emoji: "📌" }
  ],
  expense: [
    { name: "식비", emoji: "🍚" },
    { name: "교통", emoji: "🚌" },
    { name: "쇼핑", emoji: "🛍️" },
    { name: "생활", emoji: "🏠" },
    { name: "기타", emoji: "📌" }
  ]
};

// 현재 구분에 맞춰 카테고리 선택지를 새로 채웁니다.
function updateCategoryOptions() {
  const categories = categoriesByType[typeSelect.value];
  categorySelect.replaceChildren();

  for (const { name, emoji } of categories) {
    // 화면에는 '🍚 식비'로 표시하고, 선택값은 '식비'로 유지합니다.
    categorySelect.add(new Option(`${emoji} ${name}`, name));
  }
}

// 처음 화면을 열 때와 수입·지출을 바꿀 때 선택지를 갱신합니다.
updateCategoryOptions();
typeSelect.addEventListener("change", updateCategoryOptions);

// 날짜 입력칸에 기기 기준 오늘 날짜를 YYYY-MM-DD 형식으로 넣습니다.
const today = new Date();
const year = today.getFullYear();
const month = String(today.getMonth() + 1).padStart(2, "0");
const day = String(today.getDate()).padStart(2, "0");
dateInput.value = `${year}-${month}-${day}`;

// 금액에 천 단위 쉼표를 넣습니다. 예: 4500 → 4,500
const numberFormat = new Intl.NumberFormat("ko-KR");

form.addEventListener("submit", (event) => {
  // 페이지를 새로고침하지 않고 표에 내역을 추가합니다.
  event.preventDefault();

  // 빈칸이나 공백만 입력한 칸이 있으면 알림을 띄우고 해당 칸으로 이동합니다.
  const fields = [dateInput, typeSelect, categorySelect, descriptionInput, amountInput];
  const emptyField = fields.find((field) => field.value.trim() === "");

  if (emptyField) {
    alert("모든 항목을 입력해주세요.");
    emptyField.focus();
    return;
  }

  // 금액이 1원 이상의 정수인지 등 입력 조건을 확인합니다.
  if (!form.reportValidity()) {
    return;
  }

  // 최근 날짜가 위로 오도록 삽입할 위치를 찾습니다.
  // 날짜가 같으면 방금 입력한 내역이 먼저 표시됩니다.
  const insertIndex = Array.from(transactionList.rows).findIndex((existingRow) => {
    return existingRow.cells[0].textContent <= dateInput.value;
  });

  // insertIndex가 -1이면 표의 마지막에 추가합니다.
  const row = transactionList.insertRow(insertIndex);

  // 기존 CSS에 따라 수입은 파란색, 지출은 빨간색으로 표시합니다.
  row.className = typeSelect.value;
  // 쉼표와 '원'이 붙기 전의 금액을 행에 보관해 합계 계산에 사용합니다.
  row.dataset.amount = amountInput.valueAsNumber;

  // 선택 메뉴의 표시 문구를 사용해 표에도 같은 이모지를 보여줍니다.
  row.insertCell().textContent = dateInput.value;
  row.insertCell().textContent = typeSelect.selectedOptions[0].text;
  row.insertCell().textContent = categorySelect.selectedOptions[0].text;
  row.insertCell().textContent = descriptionInput.value.trim();
  row.insertCell().textContent = `${numberFormat.format(amountInput.valueAsNumber)}원`;

// 현재 내역의 맨 오른쪽 칸에 휴지통 버튼을 만듭니다.
const deleteCell = row.insertCell();
const deleteButton = document.createElement("button");

deleteButton.type = "button";
deleteButton.className = "delete-button";
deleteButton.textContent = "🗑️";
deleteButton.title = "이 내역 삭제";
deleteButton.setAttribute("aria-label", `${descriptionInput.value.trim()} 내역 삭제`);

deleteCell.appendChild(deleteButton);

// 버튼을 누르면 이 버튼이 속한 행만 삭제합니다.
deleteButton.addEventListener("click", () => {
  row.remove();

  // 마지막 행을 삭제하면 표를 숨기고 기존 안내 문구를 보여줍니다.
  if (transactionList.rows.length === 0) {
    tableWrap.hidden = true;
    emptyMessage.hidden = false;
  }
});
  // 첫 내역이 추가되면 빈 목록 안내를 숨기고 표를 보여줍니다.
  emptyMessage.hidden = true;
  tableWrap.hidden = false;

  // 날짜와 선택 항목은 유지하고, 다음 내용을 바로 입력할 수 있게 합니다.
  descriptionInput.value = "";
  amountInput.value = "";
  descriptionInput.focus();
});
// 전체 삭제 버튼은 페이지를 열 때 한 번만 연결합니다.
const clearAllButton = document.getElementById("clear-all-button");

clearAllButton.addEventListener("click", () => {
  // 실수로 눌렀을 때 취소할 수 있도록 삭제 전에 확인합니다.
  if (!window.confirm("모든 내역을 삭제할까요?")) {
    return;
  }

  // 목록의 모든 행을 비우고 '아직 내역이 없어요' 안내를 보여줍니다.
  transactionList.replaceChildren();
  tableWrap.hidden = true;
  emptyMessage.hidden = false;
});
// 표에 남아 있는 행을 기준으로 총수입, 총지출, 잔액을 계산합니다.
function updateSummary() {
  let income = 0;
  let expense = 0;

  for (const row of transactionList.rows) {
    const amount = Number(row.dataset.amount);

    if (row.classList.contains("income")) {
      income += amount;
    } else {
      expense += amount;
    }
  }

  // 기존 금액 표시와 같은 방식으로 천 단위 쉼표와 '원'을 붙입니다.
  document.getElementById("total-income").textContent = `${numberFormat.format(income)}원`;
  document.getElementById("total-expense").textContent = `${numberFormat.format(expense)}원`;
  document.getElementById("balance").textContent = `${numberFormat.format(income - expense)}원`;
  // 수입이 지출보다 적으면 경고를 보여주고, 같거나 많으면 숨깁니다.
  document.getElementById("balance-warning").hidden = income >= expense;
  // 현재 표에 남아 있는 내역을 전체, 수입, 지출로 나누어 셉니다.
  const totalCount = transactionList.rows.length;
  const incomeCount = transactionList.querySelectorAll("tr.income").length;
  const expenseCount = transactionList.querySelectorAll("tr.expense").length;

  // 내역을 추가하거나 삭제할 때마다 목록 맨 아래의 건수를 갱신합니다.
  document.getElementById("transaction-count").textContent =
  `내역 총 ${totalCount}건 - 수입 ${incomeCount}건, 지출 ${expenseCount}건`;
}

// 행이 추가되거나 삭제될 때마다 요약을 갱신합니다. 전체 삭제도 함께 반영됩니다.
const summaryObserver = new MutationObserver(updateSummary);
summaryObserver.observe(transactionList, { childList: true });

// 페이지를 처음 열었을 때도 현재 목록의 합계를 표시합니다.
updateSummary();