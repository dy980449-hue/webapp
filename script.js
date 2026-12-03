// 1. Supabase 연결 설정
const SUPABASE_URL = "https://phhjofeanxnqugcisphy.supabase.co";
const SUPABASE_KEY = "sb_publishable_9Ow1uxC6Y5QCUt6pVnoTnw_d-mnpwZt";

const DB_TYPES = {
  income: "수입",
  expense: "지출"
};

let db;
let activeAccount = null;

// 현재 계정의 모든 달 내역을 보관합니다. 월 선택은 화면에만 적용합니다.
let allTransactions = [];
let lastLoadFailed = false;

const monthInput = document.getElementById("ledger-month");
const clearAllWrap = document.getElementById("clear-all-wrap");

const loadingScreen = document.getElementById("loading-screen");
const authScreen = document.getElementById("auth-screen");
const ledgerScreen = document.getElementById("ledger-screen");

const authForm = document.getElementById("auth-form");
const emailInput = document.getElementById("auth-email");
const passwordInput = document.getElementById("auth-password");
const loginButton = document.getElementById("login-button");
const signupButton = document.getElementById("signup-button");
const logoutButton = document.getElementById("logout-button");
const authMessage = document.getElementById("auth-message");
const logoutMessage = document.getElementById("logout-message");

const form = document.getElementById("transaction-form");
const dateInput = document.getElementById("date");
const typeSelect = document.getElementById("type");
const categorySelect = document.getElementById("category");
const descriptionInput =
  document.getElementById("description") ?? document.getElementById("memo");
const amountInput = document.getElementById("amount");
const foreignAmountInput = document.getElementById("foreign-amount");
const currencySelect = document.getElementById("currency");
const rateInfo = document.getElementById("rate-info");
const addButton = document.getElementById("add-button");

const transactionList = document.getElementById("transaction-list");
const emptyMessage = document.getElementById("empty-message");
const tableWrap = document.getElementById("table-wrap");
const clearAllButton = document.getElementById("clear-all-button");
const numberFormat = new Intl.NumberFormat("ko-KR");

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

// 2. 날짜, 금액, 카테고리, 오류 표시

function getToday() {
  const today = new Date();
  const year = today.getFullYear();
  const month = String(today.getMonth() + 1).padStart(2, "0");
  const day = String(today.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function formatWon(amount) {
  return `${numberFormat.format(amount)}원`;
}

function updateCategoryOptions() {
  categorySelect.replaceChildren();

  for (const { name, emoji } of categoriesByType[typeSelect.value]) {
    categorySelect.add(new Option(`${emoji} ${name}`, name));
  }
}

typeSelect.addEventListener("change", updateCategoryOptions);

function showError(title, error) {
  const messages = {
    invalid_credentials: "이메일 또는 비밀번호를 확인해주세요.",
    email_not_confirmed: "이메일 인증을 완료한 뒤 로그인해주세요.",
    weak_password: "더 강한 비밀번호를 입력해주세요.",
    over_email_send_rate_limit: "잠시 후 인증 메일을 다시 요청해주세요.",
    over_request_rate_limit: "요청이 많아요. 잠시 후 다시 시도해주세요."
  };

  const message = [
    title,
    messages[error.code],
    error.message,
    error.details,
    error.hint
  ].filter(Boolean).join("\n");

  window.alert(message);
  return message;
}

// 3. 선택한 달의 요약과 건수

function updateSummary() {
  let income = 0;
  let expense = 0;
  let incomeCount = 0;
  let expenseCount = 0;

  for (const row of transactionList.rows) {
    const amount = Number(row.dataset.amount);

    if (row.classList.contains("income")) {
      income += amount;
      incomeCount += 1;
    } else {
      expense += amount;
      expenseCount += 1;
    }
  }

  const balance = income - expense;
  const totalCount = incomeCount + expenseCount;

  document.getElementById("total-income").textContent = formatWon(income);
  document.getElementById("total-expense").textContent = formatWon(expense);
  document.getElementById("balance").textContent = formatWon(balance);
  document.getElementById("transaction-count").textContent =
    `내역 총 ${totalCount}건 - 수입 ${incomeCount}건, 지출 ${expenseCount}건`;
  document.getElementById("balance-warning").hidden = balance >= 0;

  tableWrap.hidden = totalCount === 0;
  emptyMessage.hidden = totalCount > 0;
  emptyMessage.textContent = "이 기간의 내역이 없어요.";
}

function setLedgerBusy(busy, saving = false) {
  monthInput.disabled = busy;
  form.inert = busy;
  addButton.disabled = busy;
  addButton.textContent = saving ? "저장 중..." : "추가";
  tableWrap.inert = busy;
  clearAllButton.disabled = busy;
}

// 계정이 바뀌면 이전 계정의 전체 내역도 비웁니다.
function resetLedger() {
  allTransactions = [];
  lastLoadFailed = false;
  clearAllWrap.hidden = true;
  monthInput.value = getToday().slice(0, 7);

  transactionList.replaceChildren();
  form.reset();
  dateInput.value = getToday();
  updateCategoryOptions();
  updateSummary();
  setLedgerBusy(false);
}

function getType(value) {
  if (value === "수입" || value === "income") return "income";
  if (value === "지출" || value === "expense") return "expense";
  throw new Error(`알 수 없는 수입·지출 구분이에요: ${value}`);
}

// 4. 내역 한 줄 만들기

function createTransactionRow(transaction, account) {
  const type = getType(transaction.type);
  const category = categoriesByType[type].find(
    item => item.name === transaction.category
  );

  const row = document.createElement("tr");
  row.className = type;
  row.dataset.amount = transaction.amount;

  row.insertCell().textContent = transaction.date;
  row.insertCell().textContent = type === "income" ? "수입" : "지출";
  row.insertCell().textContent = category
    ? `${category.emoji} ${category.name}`
    : transaction.category;
  row.insertCell().textContent = transaction.description;
  row.insertCell().textContent = formatWon(transaction.amount);

  const deleteButton = document.createElement("button");
  deleteButton.type = "button";
  deleteButton.className = "delete-button";
  deleteButton.textContent = "🗑️";
  deleteButton.title = "이 내역 삭제";
  deleteButton.setAttribute("aria-label", `${transaction.description} 내역 삭제`);
  deleteButton.addEventListener("click", () => {
    deleteTransaction(account, transaction.id);
  });

  row.insertCell().appendChild(deleteButton);
  return row;
}

// 5. 전체 내역 조회와 월별 표시

function showListLoading() {
  tableWrap.hidden = true;
  emptyMessage.textContent = "⏳ 불러오는 중...";
  emptyMessage.hidden = false;
}

async function loadTransactions(account) {
  if (activeAccount !== account) return;
  showListLoading();

  try {
    await fetchAndRenderTransactions(account);
  } catch (error) {
    if (activeAccount !== account) return;
    lastLoadFailed = true;
    showLoadFailure();
    throw error;
  }
}

function showLoadFailure() {
  const hasRows = transactionList.rows.length > 0;
  tableWrap.hidden = !hasRows;
  emptyMessage.textContent = hasRows
    ? "이전 목록이에요. 최신 내역을 보려면 새로고침해주세요."
    : "내역을 불러오지 못했어요. 새로고침해주세요.";
  emptyMessage.hidden = false;
}

function renderMonth() {
  const rows = document.createDocumentFragment();

  for (const transaction of allTransactions) {
    // 예를 들어 2026-12-03은 2026-12를 선택했을 때만 표시합니다.
    if (transaction.date.slice(0, 7) === monthInput.value) {
      rows.appendChild(createTransactionRow(transaction, activeAccount));
    }
  }

  transactionList.replaceChildren(rows);
  clearAllWrap.hidden = allTransactions.length === 0;
  updateSummary();

  if (lastLoadFailed) showLoadFailure();
}

monthInput.addEventListener("change", () => {
  // 월 선택값을 지우면 기기 날짜 기준 이번 달로 돌아갑니다.
  if (!monthInput.value) monthInput.value = getToday().slice(0, 7);
  renderMonth();
});

async function fetchAndRenderTransactions(account) {
  const fetched = [];
  const pageSize = 500;
  let offset = 0;

  while (activeAccount === account) {
    const { data, count, error } = await db
      .from("transactions")
      .select("id, date, type, category, description, amount", { count: "exact" })
      .eq("user_id", account.id)
      .order("date", { ascending: false })
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .range(offset, offset + pageSize - 1);

    if (activeAccount !== account) return;
    if (error) throw error;

    fetched.push(...data);
    offset += data.length;

    if (data.length === 0 || (count !== null && offset >= count)) {
      break;
    }
  }

  if (activeAccount !== account) return;

  // 모든 페이지를 가져온 뒤에 교체해 조회 실패 시 이전 결과를 보존합니다.
  allTransactions = fetched;
  lastLoadFailed = false;
  renderMonth();
}

async function loadInitialTransactions(account) {
  if (activeAccount !== account) return;

  try {
    await loadTransactions(account);
  } catch (error) {
    if (activeAccount !== account) return;
    showError("내역 조회에 실패했어요.", error);
  } finally {
    if (activeAccount === account) setLedgerBusy(false);
  }
}

// 6. 내역 추가

form.addEventListener("submit", async (event) => {
  event.preventDefault();

  const account = activeAccount;
  if (!account || addButton.disabled) return;

  const fields = [
    dateInput, typeSelect, categorySelect, descriptionInput, amountInput
  ];
  const emptyField = fields.find(field => field.value.trim() === "");

  if (emptyField) {
    window.alert("모든 항목을 입력해주세요.");
    emptyField.focus();
    return;
  }
  if (!form.reportValidity()) return;

  let memo = descriptionInput.value.trim();
  if (rateInfo.dataset.applied === "true") {
    memo += ` (${foreignAmountInput.value} ${currencySelect.value})`;
  }

  const transaction = {
    user_id: account.id,
    date: dateInput.value,
    type: DB_TYPES[typeSelect.value],
    category: categorySelect.value,
    description: memo,
    amount: amountInput.valueAsNumber
  };

  setLedgerBusy(true, true);
  let saved = false;

  try {
    const { error } = await db.from("transactions").insert(transaction);

    if (activeAccount !== account) return;
    if (error) throw error;

    saved = true;
    setLedgerBusy(true);
    descriptionInput.value = "";
    amountInput.value = "";
    foreignAmountInput.value = "";
    rateInfo.textContent = "";
    delete rateInfo.dataset.applied;

    await loadTransactions(account);
  } catch (error) {
    if (activeAccount !== account) return;

    if (saved) {
      showError("내역은 저장됐어요. 목록을 다시 보려면 새로고침해주세요.", error);
    } else {
      setLedgerBusy(false);
      showError("내역을 저장하지 못했어요.", error);
    }
  } finally {
    if (activeAccount === account) {
      setLedgerBusy(false);
      if (saved) descriptionInput.focus();
    }
  }
});

// 7. 개별 삭제와 전체 지우기

function deleteTransaction(account, transactionId) {
  if (activeAccount !== account || clearAllButton.disabled) return;

  if (
    transactionId == null ||
    transactionId === "" ||
    (typeof transactionId === "number" && !Number.isSafeInteger(transactionId))
  ) {
    window.alert("내역 ID를 확인할 수 없어요. 새로고침한 뒤 다시 시도해주세요.");
    return;
  }

  const request = db
    .from("transactions")
    .delete({ count: "exact" })
    .eq("user_id", account.id)
    .eq("id", transactionId);

  return deleteAndReload(account, request);
}

clearAllButton.addEventListener("click", () => {
  const account = activeAccount;
  if (!account || clearAllButton.disabled || allTransactions.length === 0) return;

  const confirmed = window.confirm("다른 달을 포함한 모든 내역을 지울까요?");
  if (!confirmed || activeAccount !== account) return;

  // 로그인한 계정의 모든 달에 적용합니다.
  const request = db
    .from("transactions")
    .delete({ count: "exact" })
    .eq("user_id", account.id);

  deleteAndReload(account, request);
});

async function deleteAndReload(account, request) {
  if (activeAccount !== account || clearAllButton.disabled) return;

  setLedgerBusy(true);
  let deletedCount = null;

  try {
    const { count, error } = await request;
    if (activeAccount !== account) return;
    if (error) throw error;

    deletedCount = count;
    if (deletedCount === 0) {
      window.alert("삭제된 내역이 없어요. 이미 삭제됐거나 삭제 권한이 없을 수 있어요.");
    }

    await loadTransactions(account);
  } catch (error) {
    if (activeAccount !== account) return;

    if (deletedCount > 0) {
      showError(
        "삭제는 완료됐지만 목록을 다시 불러오지 못했어요. 새로고침해주세요.",
        error
      );
    } else if (deletedCount === 0) {
      showError("목록을 다시 불러오지 못했어요. 새로고침해주세요.", error);
    } else {
      showError("삭제 결과를 확인하지 못했어요. 새로고침해 목록을 확인해주세요.", error);
    }
  } finally {
    if (activeAccount === account) setLedgerBusy(false);
  }
}

// 8. 로그인 상태에 따라 화면 전환

function showSession(session) {
  const nextUserId = session?.user?.id ?? null;
  const previousUserId = activeAccount?.id ?? null;

  loadingScreen.hidden = true;
  authScreen.hidden = Boolean(nextUserId);
  ledgerScreen.hidden = !nextUserId;

  if (nextUserId === previousUserId) return;

  activeAccount = nextUserId ? { id: nextUserId } : null;
  resetLedger();
  authForm.reset();
  authMessage.textContent = "";
  logoutMessage.hidden = true;

  if (!activeAccount) return;

  const account = activeAccount;
  setLedgerBusy(true);
  showListLoading();
  setTimeout(() => loadInitialTransactions(account), 0);
}

function setAuthBusy(busy) {
  loginButton.disabled = busy;
  signupButton.disabled = busy;
}

// 9. 회원가입과 로그인

authForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!db || loginButton.disabled) return;

  const isSignup = event.submitter?.value === "signup";
  const credentials = {
    email: emailInput.value.trim(),
    password: passwordInput.value
  };

  setAuthBusy(true);
  authMessage.textContent = isSignup ? "회원가입 중이에요." : "로그인 중이에요.";

  try {
    if (isSignup) {
      const { data, error } = await db.auth.signUp(credentials);
      if (error) throw error;

      if (!data.session) {
        authMessage.textContent =
          "받은편지함에서 이메일 인증을 완료한 뒤 로그인해주세요.";
        passwordInput.value = "";
      }
    } else {
      const { error } = await db.auth.signInWithPassword(credentials);
      if (error) throw error;
    }
  } catch (error) {
    const title = isSignup ? "회원가입에 실패했어요." : "로그인에 실패했어요.";
    authMessage.textContent = showError(title, error);
  } finally {
    setAuthBusy(false);
  }
});

// 10. 로그아웃

logoutButton.addEventListener("click", async () => {
  logoutButton.disabled = true;
  logoutMessage.hidden = true;

  try {
    const { error } = await db.auth.signOut({ scope: "local" });
    if (error) throw error;
  } catch (error) {
    logoutMessage.textContent = showError("로그아웃에 실패했어요.", error);
    logoutMessage.hidden = false;
  } finally {
    logoutButton.disabled = false;
  }
});

// 11. Supabase 연결과 로그인 상태 복원

async function startAuth() {
  let authEventReceived = false;

  try {
    resetLedger();

    if (!SUPABASE_URL.trim() || !SUPABASE_KEY.trim()) {
      throw new Error(
        "script.js 맨 위에 Supabase 프로젝트 URL과 Publishable key를 입력해주세요."
      );
    }

    if (!window.supabase?.createClient) {
      throw new Error(
        "Supabase를 불러오지 못했어요. 인터넷 연결과 index.html의 CDN 주소를 확인해주세요."
      );
    }

    db = window.supabase.createClient(
      SUPABASE_URL.trim(),
      SUPABASE_KEY.trim(),
      {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: true
        }
      }
    );

    db.auth.onAuthStateChange((_event, session) => {
      authEventReceived = true;
      showSession(session);
    });

    const { data, error } = await db.auth.getSession();
    if (authEventReceived) return;
    if (error) throw error;

    showSession(data.session);
  } catch (error) {
    if (authEventReceived) return;

    loadingScreen.hidden = true;
    ledgerScreen.hidden = true;
    authScreen.hidden = false;
    setAuthBusy(!db);
    authMessage.textContent = showError("돈디를 시작하지 못했어요.", error);
  }
}

startAuth();