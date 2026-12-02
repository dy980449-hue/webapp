// 1. 기존 프로젝트의 URL과 Publishable key를 넣어주세요.
const SUPABASE_URL = "https://phhjofeanxnqugcisphy.supabase.co";
const SUPABASE_KEY = "sb_publishable_9Ow1uxC6Y5QCUt6pVnoTnw_d-mnpwZt";

// 기존 테이블에서 사용 중인 구분 값을 유지하세요.
// 영문으로 저장하고 있었다면 각각 "income", "expense"를 넣으세요.
const DB_TYPES = {
  income: "수입",
  expense: "지출"
};

// Supabase 연결과 현재 로그인한 계정을 관리합니다.
let db;
let activeAccount = null;

// 로그인 관련 화면과 입력칸입니다.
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

// 가계부 입력칸입니다. 내용 칸의 ID가 memo인 경우도 지원합니다.
const form = document.getElementById("transaction-form");
const dateInput = document.getElementById("date");
const typeSelect = document.getElementById("type");
const categorySelect = document.getElementById("category");
const descriptionInput =
  document.getElementById("description") ?? document.getElementById("memo");
const amountInput = document.getElementById("amount");
const addButton = document.getElementById("add-button");

// 내역 목록과 버튼을 가져옵니다.
const transactionList = document.getElementById("transaction-list");
const emptyMessage = document.getElementById("empty-message");
const tableWrap = document.getElementById("table-wrap");
const clearAllButton = document.getElementById("clear-all-button");
const numberFormat = new Intl.NumberFormat("ko-KR");

// 수입·지출별 카테고리와 이모지입니다.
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

// 기기의 현지 날짜를 YYYY-MM-DD 형식으로 만듭니다.
function getToday() {
  const today = new Date();
  const year = today.getFullYear();
  const month = String(today.getMonth() + 1).padStart(2, "0");
  const day = String(today.getDate()).padStart(2, "0");

  return `${year}-${month}-${day}`;
}

// 금액에 천 단위 쉼표와 '원'을 붙입니다.
function formatWon(amount) {
  return `${numberFormat.format(amount)}원`;
}

// 구분을 바꾸면 카테고리 선택지도 바뀝니다.
// 이모지는 화면에만 표시하고 데이터베이스에는 이름을 저장합니다.
function updateCategoryOptions() {
  categorySelect.replaceChildren();

  for (const { name, emoji } of categoriesByType[typeSelect.value]) {
    categorySelect.add(new Option(`${emoji} ${name}`, name));
  }
}

typeSelect.addEventListener("change", updateCategoryOptions);

// Supabase에서 받은 오류 내용을 알림창에 표시합니다.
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

// 3. 가계부 요약과 화면 상태

// 현재 목록을 기준으로 총수입, 총지출, 잔액과 건수를 계산합니다.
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

  // 잔액이 음수일 때만 경고 배너를 표시합니다.
  document.getElementById("balance-warning").hidden = balance >= 0;

  // 마지막 내역까지 삭제하면 표와 전체 삭제 버튼을 숨깁니다.
  tableWrap.hidden = totalCount === 0;
  emptyMessage.hidden = totalCount > 0;
  emptyMessage.textContent = "아직 내역이 없어요";
}

// 조회·추가·삭제 중에는 중복 요청을 막습니다.
function setLedgerBusy(busy, saving = false) {
  form.inert = busy;
  addButton.disabled = busy;
  addButton.textContent = saving ? "저장 중..." : "추가";
  tableWrap.inert = busy;
  clearAllButton.disabled = busy;
}

// 로그아웃하거나 계정이 바뀌면 이전 사용자의 화면을 비웁니다.
function resetLedger() {
  transactionList.replaceChildren();
  form.reset();
  dateInput.value = getToday();
  updateCategoryOptions();
  updateSummary();
  setLedgerBusy(false);
}

// 한글 또는 영문으로 저장된 구분을 기존 CSS 클래스에 맞춥니다.
function getType(value) {
  if (value === "수입" || value === "income") return "income";
  if (value === "지출" || value === "expense") return "expense";

  throw new Error(`알 수 없는 수입·지출 구분이에요: ${value}`);
}

// 4. 내역 표 만들기

function createTransactionRow(transaction, account) {
  const type = getType(transaction.type);
  const category = categoriesByType[type].find(
    (item) => item.name === transaction.category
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

  // 각 행의 휴지통에 해당 내역의 고유 ID를 연결합니다.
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

// 5. 로그인한 사용자의 내역 조회

// 빈 목록 안내와 같은 자리를 사용해 두 문구가 겹치지 않게 합니다.
function showListLoading() {
  tableWrap.hidden = true;
  emptyMessage.textContent = "⏳ 불러오는 중...";
  emptyMessage.hidden = false;
}

// 로그인 직후와 추가·삭제 후의 재조회에 같은 로딩 표시를 사용합니다.
async function loadTransactions(account) {
  if (activeAccount !== account) return;
  showListLoading();

  try {
    await fetchAndRenderTransactions(account);
  } catch (error) {
    if (activeAccount !== account) return;

    // 실패하면 이전 목록을 복원하고 기존 오류 알림도 유지합니다.
    const hasRows = transactionList.children.length > 0;
    tableWrap.hidden = !hasRows;
    emptyMessage.textContent = hasRows
      ? "이전 목록이에요. 최신 내역을 보려면 새로고침해주세요."
      : "내역을 불러오지 못했어요. 새로고침해주세요.";
    emptyMessage.hidden = false;
    throw error;
  }
}

async function fetchAndRenderTransactions(account) {
  const rows = document.createDocumentFragment();
  const pageSize = 500;
  let offset = 0;

  // 내역이 많아도 합계에서 빠지지 않도록 나누어 조회합니다.
  while (activeAccount === account) {
    const { data, count, error } = await db
      .from("transactions")
      .select("id, date, type, category, description, amount", { count: "exact" })
      .eq("user_id", account.id)
      .order("date", { ascending: false })
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .range(offset, offset + pageSize - 1);

    // 요청 도중 계정이 바뀌면 이전 계정의 응답을 화면에 표시하지 않습니다.
    if (activeAccount !== account) return;
    if (error) throw error;

    for (const transaction of data) {
      rows.appendChild(createTransactionRow(transaction, account));
    }

    offset += data.length;

    if (data.length === 0 || (count !== null && offset >= count)) {
      break;
    }
  }

  if (activeAccount !== account) return;

  // 조회가 모두 끝나면 목록과 요약을 함께 갱신합니다.
  transactionList.replaceChildren(rows);
  updateSummary();
}

// 로그인하거나 새로고침한 직후 내역을 불러옵니다.
async function loadInitialTransactions(account) {
  if (activeAccount !== account) return;

  try {
    await loadTransactions(account);
  } catch (error) {
    if (activeAccount !== account) return;

    showError("내역 조회에 실패했어요.", error);
  } finally {
    if (activeAccount === account) {
      setLedgerBusy(false);
    }
  }
}

// 6. Supabase에 내역 추가

form.addEventListener("submit", async (event) => {
  event.preventDefault();

  const account = activeAccount;
  if (!account || addButton.disabled) return;

  // 공백만 입력한 내용도 빈칸으로 처리합니다.
  const fields = [dateInput, typeSelect, categorySelect, descriptionInput, amountInput];
  const emptyField = fields.find((field) => field.value.trim() === "");

  if (emptyField) {
    window.alert("모든 항목을 입력해주세요.");
    emptyField.focus();
    return;
  }

  // 금액이 1원 이상의 정수인지 확인합니다.
  if (!form.reportValidity()) return;

  const memo = descriptionInput.value.trim();

  // 내용 칸에 입력한 memo는 description 컬럼에 저장합니다.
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

    // 저장에 성공한 뒤 내용과 금액만 비웁니다.
    saved = true;
    setLedgerBusy(true); // 저장은 끝났지만 목록 조회 중에는 잠금을 유지합니다.
    descriptionInput.value = "";
    amountInput.value = "";

    await loadTransactions(account);
  } catch (error) {
    if (activeAccount !== account) return;

    if (saved) {
      showError("내역은 저장됐어요. 목록을 다시 보려면 새로고침해주세요.", error);
    } else {
      setLedgerBusy(false); // 오류 알림을 띄우기 전에 버튼을 복원합니다.
      showError("내역을 저장하지 못했어요.", error);
    }
  } finally {
    if (activeAccount === account) {
      setLedgerBusy(false);
      if (saved) descriptionInput.focus();
    }
  }
});

// 7. Supabase에서 개별 삭제와 전체 삭제

// 휴지통을 누르면 내 계정의 내역 중 ID가 일치하는 한 건만 삭제합니다.
function deleteTransaction(account, transactionId) {
  if (activeAccount !== account || clearAllButton.disabled) return;

  // ID가 없거나 숫자로 정확히 표현할 수 없으면 삭제 요청을 중단합니다.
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

// 전체 삭제는 확인을 받은 뒤 로그인한 사용자의 내역에만 적용합니다.
clearAllButton.addEventListener("click", () => {
  const account = activeAccount;

  if (!account || clearAllButton.disabled || transactionList.rows.length === 0) {
    return;
  }

  const confirmed = window.confirm(
    "현재 로그인한 계정의 모든 내역을 삭제할까요?\n삭제한 내역은 되돌릴 수 없어요."
  );

  if (!confirmed || activeAccount !== account) return;

  const request = db
    .from("transactions")
    .delete({ count: "exact" })
    .eq("user_id", account.id);

  deleteAndReload(account, request);
});

// 두 삭제 버튼 모두 요청이 끝나면 Supabase에서 목록을 다시 불러옵니다.
async function deleteAndReload(account, request) {
  if (activeAccount !== account || clearAllButton.disabled) return;

  setLedgerBusy(true);
  let deletedCount = null;

  try {
    const { count, error } = await request;

    if (activeAccount !== account) return;
    if (error) throw error;

    deletedCount = count;

    // 이미 다른 탭에서 지웠거나 삭제 권한이 없으면 0건일 수 있습니다.
    if (deletedCount === 0) {
      window.alert(
        "삭제된 내역이 없어요. 이미 삭제됐거나 삭제 권한이 없을 수 있어요."
      );
    }

    // 삭제 결과를 반영해 목록, 합계, 건수, 잔액 경고를 다시 표시합니다.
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
    if (activeAccount === account) {
      setLedgerBusy(false);
    }
  }
}

// 8. 로그인 상태에 따라 화면 전환

function showSession(session) {
  const nextUserId = session?.user?.id ?? null;
  const previousUserId = activeAccount?.id ?? null;

  loadingScreen.hidden = true;
  authScreen.hidden = Boolean(nextUserId);
  ledgerScreen.hidden = !nextUserId;

  // 같은 계정의 로그인 토큰이 갱신될 때는 입력 중인 내용을 유지합니다.
  if (nextUserId === previousUserId) return;

  // 새 로그인마다 별도 객체를 만들어 이전 요청과 구분합니다.
  activeAccount = nextUserId ? { id: nextUserId } : null;

  resetLedger();
  authForm.reset();
  authMessage.textContent = "";
  logoutMessage.hidden = true;

  // 로그아웃한 경우에는 화면만 비우고 조회를 마칩니다.
  if (!activeAccount) return;

  const account = activeAccount;
  setLedgerBusy(true);
  showListLoading();

  // 인증 상태 변경 처리가 끝난 뒤에 데이터베이스 조회를 시작합니다.
  setTimeout(() => loadInitialTransactions(account), 0);
}

// 인증 요청 중에는 로그인과 회원가입의 중복 클릭을 막습니다.
function setAuthBusy(busy) {
  loginButton.disabled = busy;
  signupButton.disabled = busy;
}

// 9. 이메일 회원가입과 로그인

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

      // 이메일 인증이 필요한 프로젝트에서는 인증 메일을 안내합니다.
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
    // 로그아웃이 완료되면 showSession에서 화면의 목록과 요약을 비웁니다.
    const { error } = await db.auth.signOut({ scope: "local" });
    if (error) throw error;
  } catch (error) {
    logoutMessage.textContent = showError("로그아웃에 실패했어요.", error);
    logoutMessage.hidden = false;
  } finally {
    logoutButton.disabled = false;
  }
});

// 11. Supabase 연결과 새로고침 후 로그인 상태 복원
async function startAuth() {
  let authEventReceived = false;

  try {
    // 초기화 중 오류가 생겨도 아래 catch에서 안내할 수 있도록 합니다.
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

    // 로그인, 로그아웃, 다른 탭에서의 계정 변경을 바로 반영합니다.
    db.auth.onAuthStateChange((_event, session) => {
      authEventReceived = true;
      showSession(session);
    });

    // 새로고침 직후에는 브라우저에 저장된 로그인 상태도 직접 확인합니다.
    const { data, error } = await db.auth.getSession();

    // 조회 중 로그인 상태가 바뀌었다면 더 최근에 받은 알림을 우선합니다.
    if (authEventReceived) return;
    if (error) throw error;

    // 로그인되어 있으면 가계부를, 아니면 로그인 화면을 보여줍니다.
    showSession(data.session);
  } catch (error) {
    if (authEventReceived) return;

    // 오류가 나면 대기 화면을 닫고 로그인 화면에 원인을 표시합니다.
    loadingScreen.hidden = true;
    ledgerScreen.hidden = true;
    authScreen.hidden = false;

    // 연결이 완료된 경우에는 사용자가 다시 로그인할 수 있습니다.
    setAuthBusy(!db);
    authMessage.textContent = showError("돈디를 시작하지 못했어요.", error);
  }
}

// 초기화는 여기서 한 번만 실행합니다.
startAuth();